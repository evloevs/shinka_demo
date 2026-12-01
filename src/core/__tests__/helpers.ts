import type { PostState, TicketState, TicketStatus } from "../types";

/** Все тесты идут в Алматы, 1 декабря 2026. T("10:30") → момент UTC. */
export const TZ = "Asia/Almaty";
export const DAY = "2026-12-01";
export const T = (hm: string) => new Date(`${DAY}T${hm}:00+05:00`);

let seq = 0;
export function ticket(p: Partial<TicketState> & { at: string; status?: TicketStatus }): TicketState {
  seq++;
  const at = T(p.at);
  return {
    id: p.id ?? `t${seq}`,
    number: p.number ?? seq,
    status: p.status ?? "BOOKED",
    scheduledAt: p.scheduledAt ?? at,
    sortAt: p.sortAt ?? at,
    plannedMinutes: p.plannedMinutes ?? 30,
    postId: p.postId ?? null,
    arrivedAt: p.arrivedAt ?? null,
    calledAt: p.calledAt ?? null,
    startedAt: p.startedAt ?? null,
    finishedAt: p.finishedAt ?? null,
  };
}

export function post(id: string, number: number, p: Partial<PostState> = {}): PostState {
  return { id, number, status: "ACTIVE", pausedUntil: null, acceptsOnline: true, ...p };
}
