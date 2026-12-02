/** Ошибки бизнес-логики с кодом — клиент показывает понятный текст по коду. */
export type TicketErrorCode =
  | "NOT_FOUND"
  | "POINT_CLOSED"
  | "BAD_INPUT"
  | "BAD_PLATE"
  | "BAD_PHONE"
  | "UNKNOWN_SERVICE"
  | "SLOT_TAKEN"
  | "DUPLICATE"
  | "DEVICE_LIMIT"
  | "ACTION_NOT_ALLOWED"
  | "SKIP_LIMIT"
  | "NOBODY_TO_CALL"
  | "UNAUTHORIZED";

export class TicketError extends Error {
  constructor(
    public code: TicketErrorCode,
    public details: Record<string, unknown> = {},
    public status = 400,
  ) {
    super(code);
  }
}
