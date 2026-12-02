import { addMinutes, atLocalMinutes, listSlots, parseDateKey, serviceDayKey, toLocalParts, zonedToUtc, type Slot } from "@/core";
import type { Point, Post } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { busyFromTickets, hoursFor, loadQueueState, toPostState } from "./state";

export interface DaySlots {
  date: string;
  closed: boolean;
  slots: Slot[];
}

/** Свободное время на дату для работы длительностью `minutes`. */
export async function getDaySlots(
  point: Point & { posts: Post[] },
  date: string,
  minutes: number,
  channel: "ONLINE" | "STAFF",
  now = new Date(),
): Promise<DaySlots> {
  const { year, month, day } = parseDateKey(date);
  const weekday = toLocalParts(zonedToUtc(point.timezone, year, month, day, 12), point.timezone).weekday;
  const hours = hoursFor(point, weekday);
  if (!hours || point.mode === "CLOSED") return { date, closed: true, slots: [] };

  const today = serviceDayKey(now, point.timezone, point.numberResetTime);
  let busy;
  if (date === today) {
    const state = await loadQueueState(point.id, now);
    busy = busyFromTickets(state.tickets, state.estimate);
  } else {
    const from = atLocalMinutes(date, 0, point.timezone);
    const tickets = await db.ticket.findMany({
      where: { pointId: point.id, scheduledAt: { gte: from, lt: addMinutes(from, 24 * 60) } },
    });
    busy = busyFromTickets(tickets, null);
  }

  const posts = point.posts.map(toPostState);
  const slots = listSlots({
    dateKey: date,
    tz: point.timezone,
    hours,
    stepMinutes: point.slotStepMinutes,
    durationMinutes: minutes,
    // Паузы постов действуют только сегодня
    posts: date === today ? posts : posts.map((p) => (p.status === "PAUSED" ? { ...p, status: "ACTIVE" as const } : p)),
    busy,
    now,
    minLeadMinutes: channel === "ONLINE" ? point.minLeadMinutes : 0,
    channel,
  });
  const fullToday = date === today && point.mode === "FULL";
  return { date, closed: false, slots: fullToday ? slots.map((s) => ({ ...s, available: false })) : slots };
}
