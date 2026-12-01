/**
 * Доменные типы ядра. Модуль не зависит от Next.js и Prisma —
 * его можно переиспользовать в мобильном приложении и воркерах.
 */

export const VEHICLE_TYPES = ["CAR", "CROSSOVER", "SUV", "MINIVAN", "TRUCK"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

/** R13…R22. Значение 22 означает «R22 и больше». */
export const RADII = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22] as const;
export type Radius = (typeof RADII)[number];

export const TICKET_STATUSES = [
  "BOOKED", // записан, ещё не приехал
  "ARRIVED", // на месте, ждёт вызова
  "CALLED", // вызван на пост
  "IN_SERVICE", // в работе
  "DONE", // готово
  "CANCELLED", // отменён клиентом или администратором
  "NO_SHOW", // не явился
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const ACTIVE_STATUSES: readonly TicketStatus[] = ["BOOKED", "ARRIVED", "CALLED", "IN_SERVICE"];
export const WAITING_STATUSES: readonly TicketStatus[] = ["BOOKED", "ARRIVED"];

export type TicketSource = "ONLINE" | "STAFF";
export type PostStatus = "ACTIVE" | "PAUSED" | "OFF";

/** Минимальное состояние поста, нужное алгоритмам. */
export interface PostState {
  id: string;
  number: number;
  status: PostStatus;
  /** Конец паузы. null при status=PAUSED — пауза без срока (пост исключается). */
  pausedUntil?: Date | null;
  /** Принимает онлайн-записи. */
  acceptsOnline: boolean;
}

/** Минимальное состояние талона (записи на день), нужное алгоритмам. */
export interface TicketState {
  id: string;
  number: number;
  status: TicketStatus;
  /** Время записи. */
  scheduledAt: Date;
  /** Ключ сортировки в очереди. Изначально = scheduledAt, сдвигается при «пропустить вперёд». */
  sortAt: Date;
  /** Плановая длительность работ, мин (по прайсу с учётом типа авто и радиуса). */
  plannedMinutes: number;
  postId?: string | null;
  arrivedAt?: Date | null;
  calledAt?: Date | null;
  startedAt?: Date | null;
  finishedAt?: Date | null;
}
