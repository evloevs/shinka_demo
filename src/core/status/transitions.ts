import type { TicketStatus } from "../types";

/**
 * Модель статусов талона.
 *
 *  BOOKED ──приехал──▶ ARRIVED ──вызов──▶ CALLED ──начали──▶ IN_SERVICE ──▶ DONE
 *    │  └────────────вызов (клиент в пути)─────▲  │ ↺ повторный вызов   ↺ перенос на пост
 *    │                                          │  └──не явился──▶ NO_SHOW ──вернуть──▶ ARRIVED
 *    └──отмена──▶ CANCELLED       CALLED ──вернуть в очередь──▶ ARRIVED
 */
export const TICKET_ACTIONS = {
  arrive: { from: ["BOOKED"], to: "ARRIVED" },
  call: { from: ["BOOKED", "ARRIVED"], to: "CALLED" },
  recall: { from: ["CALLED"], to: "CALLED" },
  start: { from: ["CALLED", "ARRIVED", "BOOKED"], to: "IN_SERVICE" },
  finish: { from: ["IN_SERVICE"], to: "DONE" },
  noShow: { from: ["CALLED", "BOOKED"], to: "NO_SHOW" },
  requeue: { from: ["CALLED", "NO_SHOW"], to: "ARRIVED" },
  transfer: { from: ["CALLED", "IN_SERVICE"], to: null }, // статус не меняется, меняется пост
  defer: { from: ["BOOKED", "ARRIVED"], to: null },
  cancel: { from: ["BOOKED", "ARRIVED", "CALLED"], to: "CANCELLED" },
} as const satisfies Record<string, { from: readonly TicketStatus[]; to: TicketStatus | null }>;

export type TicketAction = keyof typeof TICKET_ACTIONS;

export function canApply(action: TicketAction, status: TicketStatus): boolean {
  return (TICKET_ACTIONS[action].from as readonly TicketStatus[]).includes(status);
}

/** Новый статус после действия. Бросает ошибку, если переход запрещён. */
export function applyAction(action: TicketAction, status: TicketStatus): TicketStatus {
  if (!canApply(action, status)) {
    throw new Error(`Действие «${action}» недоступно для статуса ${status}`);
  }
  return TICKET_ACTIONS[action].to ?? status;
}

/** Клиенту показываем «скоро ваша очередь», когда перед ним ≤ этого числа машин. */
export const SOON_THRESHOLD = 2;
