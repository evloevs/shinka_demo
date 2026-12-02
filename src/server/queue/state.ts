import {
  ACTIVE_STATUSES,
  addMinutes,
  estimateQueue,
  findExpired,
  serviceDayKey,
  type BusyInterval,
  type PostState,
  type QueueEstimate,
  type TicketState,
  type WeekSchedule,
  type WorkingHours,
} from "@/core";
import type { Point, Post, Ticket } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { mutatePoint } from "@/server/realtime/mutate";

export const toPostState = (p: Post): PostState => ({
  id: p.id,
  number: p.number,
  status: p.status,
  pausedUntil: p.pausedUntil,
  acceptsOnline: p.acceptsOnline,
});

export const toTicketState = (t: Ticket): TicketState => ({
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
});

export function hoursFor(point: Point, weekday: number): WorkingHours | null {
  return (point.workingHours as unknown as WeekSchedule)[weekday] ?? null;
}

export interface QueueState {
  point: Point & { posts: Post[] };
  today: string;
  tickets: Ticket[];
  posts: PostState[];
  states: TicketState[];
  estimate: QueueEstimate;
  now: Date;
}

/** Состояние очереди точки на текущие рабочие сутки. */
export async function loadQueueState(pointId: string, now = new Date()): Promise<QueueState> {
  const point = await db.point.findUniqueOrThrow({
    where: { id: pointId },
    include: { posts: { orderBy: { number: "asc" } } },
  });
  const today = serviceDayKey(now, point.timezone, point.numberResetTime);
  const tickets = await db.ticket.findMany({
    where: { pointId, serviceDay: today },
    orderBy: [{ sortAt: "asc" }, { number: "asc" }],
  });
  const posts = point.posts.map(toPostState);
  const states = tickets.map(toTicketState);
  const estimate = estimateQueue(posts, states, now, { callAheadMinutes: point.callAheadMinutes });
  return { point, today, tickets, posts, states, estimate, now };
}

/** Интервалы занятости постов для расчёта свободных слотов. */
export function busyFromTickets(tickets: Ticket[], estimate: QueueEstimate | null): BusyInterval[] {
  return tickets
    .filter((t) => ACTIVE_STATUSES.includes(t.status))
    .map((t) => {
      const est = estimate?.tickets.get(t.id);
      const start = t.status === "IN_SERVICE" ? (t.startedAt ?? t.scheduledAt) : (est?.startAt ?? t.scheduledAt);
      const speed = estimate?.speed ?? 1;
      return { start, end: addMinutes(start, t.plannedMinutes * speed), online: t.source === "ONLINE" };
    });
}

/**
 * Сгорание талонов (не явился после вызова / не приехал к записи).
 * Вызывается лениво при чтении очереди и периодически, пока кто-то смотрит на точку.
 */
export async function expireTickets(pointId: string, now = new Date()): Promise<number> {
  const point = await db.point.findUniqueOrThrow({ where: { id: pointId } });
  const today = serviceDayKey(now, point.timezone, point.numberResetTime);
  const candidates = await db.ticket.findMany({
    where: {
      pointId,
      status: { in: ["CALLED", "BOOKED"] },
      scheduledAt: { lte: now },
      serviceDay: { lte: today },
    },
  });
  const expired = findExpired(candidates.map(toTicketState), now, {
    noShowMinutes: point.noShowMinutes,
    lateMinutes: point.lateMinutes,
  });
  if (expired.length === 0) return 0;
  const ids = expired.map((t) => t.id);
  await mutatePoint(
    pointId,
    "NO_SHOW",
    async (tx) => {
      await tx.ticket.updateMany({
        where: { id: { in: ids }, status: { in: ["CALLED", "BOOKED"] } },
        data: { status: "NO_SHOW", closedAt: now },
      });
      await tx.event.createMany({
        data: expired.map((t) => ({ pointId, ticketId: t.id, postId: t.postId, actor: "SYSTEM" as const, type: "NO_SHOW" })),
      });
      return ids;
    },
    (v) => v,
  );
  return ids.length;
}
