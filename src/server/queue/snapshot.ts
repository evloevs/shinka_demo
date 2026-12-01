import {
  ACTIVE_STATUSES,
  estimateQueue,
  firstAvailable,
  serviceDayKey,
  toLocalParts,
  type PostState,
  type TicketState,
  type WeekSchedule,
} from "@/core";
import { db } from "@/server/db";

/**
 * Состояние очереди точки «прямо сейчас»: загружает данные из БД
 * и прогоняет их через ядро (src/core). Используется страницами,
 * API и (на этапе 2) real-time каналом.
 */
export async function loadPointQueue(slug: string, now = new Date()) {
  const point = await db.point.findUnique({
    where: { slug },
    include: { posts: { orderBy: { number: "asc" } } },
  });
  if (!point) return null;

  const today = serviceDayKey(now, point.timezone, point.numberResetTime);
  const tickets = await db.ticket.findMany({
    where: { pointId: point.id, serviceDay: today },
    orderBy: [{ sortAt: "asc" }, { number: "asc" }],
  });

  const posts: PostState[] = point.posts.map((p) => ({
    id: p.id,
    number: p.number,
    status: p.status,
    pausedUntil: p.pausedUntil,
    acceptsOnline: p.acceptsOnline,
  }));
  const states: TicketState[] = tickets.map((t) => ({
    id: t.id,
    number: t.number,
    status: t.status,
    scheduledAt: t.scheduledAt,
    sortAt: t.sortAt,
    plannedMinutes: t.plannedMinutes,
    postId: t.postId,
    arrivedAt: t.arrivedAt,
    calledAt: t.calledAt,
    startedAt: t.startedAt,
    finishedAt: t.finishedAt,
  }));

  const estimate = estimateQueue(posts, states, now, { callAheadMinutes: point.callAheadMinutes });

  // Ближайшее окно для новой записи (типовая переобувка ~40 мин)
  const hours = (point.workingHours as unknown as WeekSchedule)[toLocalParts(now, point.timezone).weekday] ?? null;
  const active = tickets.filter((t) => ACTIVE_STATUSES.includes(t.status));
  const nextSlot = firstAvailable({
    dateKey: today,
    tz: point.timezone,
    hours,
    stepMinutes: point.slotStepMinutes,
    durationMinutes: 40,
    posts,
    busy: active.map((t) => {
      const est = estimate.tickets.get(t.id);
      const start = est?.startAt ?? t.startedAt ?? t.scheduledAt;
      return {
        start,
        end: new Date(start.getTime() + t.plannedMinutes * estimate.speed * 60000),
        online: t.source === "ONLINE",
      };
    }),
    now,
    minLeadMinutes: point.minLeadMinutes,
    channel: "ONLINE",
  });

  const waitingEstimates = [...estimate.tickets.values()];
  const firstWait = waitingEstimates.length ? Math.min(...waitingEstimates.map((e) => e.waitMinutes)) : 0;

  return {
    point,
    today,
    tickets,
    estimate,
    summary: {
      waiting: estimate.waitingCount,
      inService: tickets.filter((t) => t.status === "IN_SERVICE" || t.status === "CALLED").length,
      activePosts: estimate.activePosts,
      totalPosts: posts.length,
      lastInQueueWait: waitingEstimates.length ? Math.max(...waitingEstimates.map((e) => e.waitMinutes)) : 0,
      firstWait,
      nextSlot: nextSlot?.hm ?? null,
      isOpen: point.mode === "OPEN" && hours !== null,
    },
  };
}

export type PointQueue = NonNullable<Awaited<ReturnType<typeof loadPointQueue>>>;
