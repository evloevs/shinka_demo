import type { TicketState } from "../types";
import { addMinutes } from "../time/zoned";
import { compareQueue } from "./order";

export interface DispatchOptions {
  /** За сколько минут до времени записи можно вызвать клиента, который ещё не отметился. */
  callAheadMinutes: number;
}

export const DEFAULT_DISPATCH: DispatchOptions = { callAheadMinutes: 10 };

/**
 * С какого момента талон можно вызывать.
 * Приехавший (ARRIVED) — сразу; записанный (BOOKED) — за callAhead минут до своего места в очереди.
 */
export function availableFrom(t: TicketState, now: Date, opts: DispatchOptions = DEFAULT_DISPATCH): Date {
  if (t.status === "ARRIVED") return now;
  const from = addMinutes(t.sortAt, -opts.callAheadMinutes);
  return from > now ? from : now;
}

/**
 * Кого вызвать на освободившийся пост.
 * Среди тех, кого уже можно вызывать, берём первого по порядку очереди —
 * так ранняя запись не теряет место, а приехавшие раньше заполняют простои.
 */
export function pickNext(
  tickets: readonly TicketState[],
  now: Date,
  opts: DispatchOptions = DEFAULT_DISPATCH,
): TicketState | null {
  const candidates = tickets
    .filter((t) => (t.status === "ARRIVED" || t.status === "BOOKED") && availableFrom(t, now, opts) <= now)
    .sort(compareQueue);
  return candidates[0] ?? null;
}

export interface ExpiryOptions {
  /** Через сколько минут после вызова талон сгорает. */
  noShowMinutes: number;
  /** Через сколько минут после времени записи сгорает неотметившийся клиент. */
  lateMinutes: number;
}

/** Талоны, которые пора перевести в NO_SHOW. */
export function findExpired(tickets: readonly TicketState[], now: Date, opts: ExpiryOptions): TicketState[] {
  return tickets.filter((t) => {
    if (t.status === "CALLED" && t.calledAt) return addMinutes(t.calledAt, opts.noShowMinutes) <= now;
    if (t.status === "BOOKED") return addMinutes(t.scheduledAt, opts.lateMinutes) <= now;
    return false;
  });
}
