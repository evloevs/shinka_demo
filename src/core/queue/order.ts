import { WAITING_STATUSES, type TicketState } from "../types";

/**
 * Порядок очереди дня. Сортировка по sortAt (изначально = время записи),
 * при равенстве — по номеру талона.
 */
export function compareQueue(a: TicketState, b: TicketState): number {
  return a.sortAt.getTime() - b.sortAt.getTime() || a.number - b.number;
}

export function waitingQueue(tickets: readonly TicketState[]): TicketState[] {
  return tickets.filter((t) => WAITING_STATUSES.includes(t.status)).sort(compareQueue);
}

export interface Position {
  /** 1 — следующий. */
  position: number;
  /** Сколько машин в очереди перед клиентом. */
  ahead: number;
}

export function positionOf(tickets: readonly TicketState[], ticketId: string): Position | null {
  const queue = waitingQueue(tickets);
  const idx = queue.findIndex((t) => t.id === ticketId);
  if (idx === -1) return null;
  return { position: idx + 1, ahead: idx };
}

/** Новый sortAt, ставящий талон сразу после `after` и до `before`. */
function between(after: TicketState, before: TicketState | undefined): Date {
  const a = after.sortAt.getTime();
  if (!before) return new Date(a + 1000);
  const b = before.sortAt.getTime();
  const gap = b - a;
  return new Date(gap > 1 ? a + Math.min(1000, Math.floor(gap / 2)) : a + 1);
}

/**
 * «Пропустить вперёд на k машин»: клиент встаёт после k-го следующего за ним.
 * Возвращает новый sortAt или null, если пропускать некого.
 */
export function deferSortAt(tickets: readonly TicketState[], ticketId: string, k: number): Date | null {
  const queue = waitingQueue(tickets);
  const idx = queue.findIndex((t) => t.id === ticketId);
  if (idx === -1 || k < 1) return null;
  const rest = queue.filter((t) => t.id !== ticketId);
  const targetIdx = Math.min(idx + k - 1, rest.length - 1);
  if (targetIdx < idx) return null; // он уже последний
  return between(rest[targetIdx], rest[targetIdx + 1]);
}

/**
 * Вернуть в очередь (после неявки/по просьбе): встаёт после `afterCount` первых
 * ожидающих. Если очередь короче — в конец, но не раньше `now`.
 */
export function requeueSortAt(
  tickets: readonly TicketState[],
  ticketId: string,
  afterCount: number,
  now: Date,
): Date {
  const rest = waitingQueue(tickets).filter((t) => t.id !== ticketId);
  if (rest.length === 0 || afterCount <= 0) {
    const first = rest[0];
    return first ? new Date(first.sortAt.getTime() - 1000) : now;
  }
  const targetIdx = Math.min(afterCount, rest.length) - 1;
  return between(rest[targetIdx], rest[targetIdx + 1]);
}
