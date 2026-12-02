import type { PostState, TicketState } from "../types";
import { addMinutes, diffMinutes } from "../time/zoned";
import { availableFrom, DEFAULT_DISPATCH, type DispatchOptions } from "./dispatch";
import { compareQueue, waitingQueue } from "./order";
import { speedFactor } from "./speed";

/**
 * Прогноз ожидания — детерминированная симуляция того же диспетчера (pickNext),
 * что работает на постах. Поэтому прогноз и реальность расходятся только
 * из-за случайностей (опоздания, нестандартный ремонт), а не из-за разной логики.
 */

export interface EstimateOptions extends DispatchOptions {
  /** Сколько минимум ещё займёт машина, которая уже «пересидела» норматив. */
  minRemainingMinutes: number;
  /** Сколько в среднем клиент идёт на пост после вызова. */
  walkUpMinutes: number;
  /** Шаг округления диапазона. */
  roundToMinutes: number;
  /** Максимальный разброс в каждую сторону, мин (при длинной очереди ±40% — слишком широко). */
  maxSpreadMinutes: number;
  /** Принудительный коэффициент скорости (иначе считается по сегодняшним DONE). */
  speed?: number;
}

export const DEFAULT_ESTIMATE: EstimateOptions = {
  ...DEFAULT_DISPATCH,
  minRemainingMinutes: 3,
  walkUpMinutes: 3,
  roundToMinutes: 5,
  maxSpreadMinutes: 30,
};

export interface TicketEstimate {
  ticketId: string;
  /** Машин в очереди перед клиентом. */
  ahead: number;
  /** Наиболее вероятный момент начала работ. */
  startAt: Date;
  /** Диапазон «примерно с … до …» (округлён). */
  startFrom: Date;
  startTo: Date;
  /** Ожидание от текущего момента, мин (округлено). */
  waitMinutes: number;
  waitFromMinutes: number;
  waitToMinutes: number;
  /** Опоздание точки относительно времени записи, мин (>0 — задержка). */
  delayMinutes: number;
  /** Прогнозный пост. */
  postId: string;
}

export interface PostForecast {
  postId: string;
  /** Когда освободится от текущей работы (null — пост не работает). */
  freeAt: Date | null;
}

export interface QueueEstimate {
  /** Нет ни одного работающего поста — прогноз невозможен. */
  unavailable: boolean;
  speed: number;
  activePosts: number;
  waitingCount: number;
  tickets: Map<string, TicketEstimate>;
  posts: PostForecast[];
}

const floorTo = (d: Date, step: number) => new Date(Math.floor(d.getTime() / (step * 60000)) * step * 60000);
const ceilTo = (d: Date, step: number) => new Date(Math.ceil(d.getTime() / (step * 60000)) * step * 60000);

/** Неопределённость растёт с позицией в очереди: ±15% для первого, до ±40%. */
export function uncertainty(ahead: number): number {
  return Math.min(0.4, 0.15 + 0.03 * ahead);
}

function initialFreeAt(
  post: PostState,
  tickets: readonly TicketState[],
  now: Date,
  speed: number,
  opts: EstimateOptions,
): Date | null {
  if (post.status === "OFF") return null;
  let base = now;
  if (post.status === "PAUSED") {
    if (!post.pausedUntil) return null;
    if (post.pausedUntil > base) base = post.pausedUntil;
  }
  let freeAt = base;
  for (const t of tickets) {
    if (t.postId !== post.id) continue;
    if (t.status === "IN_SERVICE") {
      const started = t.startedAt ?? now;
      const end = addMinutes(started, t.plannedMinutes * speed);
      const floor = addMinutes(now, opts.minRemainingMinutes);
      const candidate = end > floor ? end : floor;
      if (candidate > freeAt) freeAt = candidate;
    } else if (t.status === "CALLED") {
      const end = addMinutes(now, opts.walkUpMinutes + t.plannedMinutes * speed);
      if (end > freeAt) freeAt = end;
    }
  }
  return freeAt;
}

export function estimateQueue(
  posts: readonly PostState[],
  tickets: readonly TicketState[],
  now: Date,
  options: Partial<EstimateOptions> = {},
): QueueEstimate {
  const opts = { ...DEFAULT_ESTIMATE, ...options };
  const speed = opts.speed ?? speedFactor(tickets);

  const forecasts: PostForecast[] = posts.map((p) => ({
    postId: p.id,
    freeAt: initialFreeAt(p, tickets, now, speed, opts),
  }));
  const working = forecasts
    .map((f) => ({ postId: f.postId, number: posts.find((p) => p.id === f.postId)!.number, freeAt: f.freeAt }))
    .filter((f): f is { postId: string; number: number; freeAt: Date } => f.freeAt !== null);

  const queue = waitingQueue(tickets);
  const result: QueueEstimate = {
    unavailable: working.length === 0,
    speed,
    activePosts: working.length,
    waitingCount: queue.length,
    tickets: new Map(),
    posts: forecasts,
  };
  if (working.length === 0) return result;

  const aheadOf = new Map(queue.map((t, i) => [t.id, i]));
  const remaining = queue.map((t) => ({ t, from: availableFrom(t, now, opts) }));

  // Событийная симуляция: берём пост, который освободится раньше всех,
  // и отдаём ему первого по очереди из тех, кого к этому моменту можно вызвать.
  while (remaining.length > 0) {
    working.sort((a, b) => a.freeAt.getTime() - b.freeAt.getTime() || a.number - b.number);
    const post = working[0];
    const t = post.freeAt;

    let pickIdx = -1;
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].from > t) continue;
      if (pickIdx === -1 || compareQueue(remaining[i].t, remaining[pickIdx].t) < 0) pickIdx = i;
    }
    if (pickIdx === -1) {
      // Пост простаивает до появления ближайшего клиента.
      post.freeAt = new Date(Math.min(...remaining.map((r) => r.from.getTime())));
      continue;
    }

    const { t: ticket, from } = remaining.splice(pickIdx, 1)[0];
    const startAt = t;
    post.freeAt = addMinutes(startAt, ticket.plannedMinutes * speed);

    const ahead = aheadOf.get(ticket.id)!;
    const wait = Math.max(0, diffMinutes(startAt, now));
    const spread = Math.min(wait * uncertainty(ahead), opts.maxSpreadMinutes);
    let fromAt = addMinutes(startAt, -spread);
    if (fromAt < from) fromAt = from;
    const startFrom = floorTo(fromAt, opts.roundToMinutes);
    let startTo = ceilTo(addMinutes(startAt, spread), opts.roundToMinutes);
    if (startTo.getTime() - startFrom.getTime() < opts.roundToMinutes * 60000) {
      startTo = addMinutes(startFrom, opts.roundToMinutes);
    }

    result.tickets.set(ticket.id, {
      ticketId: ticket.id,
      ahead,
      startAt,
      startFrom: startFrom < now ? now : startFrom,
      startTo,
      waitMinutes: Math.round(wait),
      waitFromMinutes: Math.max(0, Math.round(diffMinutes(startFrom, now))),
      waitToMinutes: Math.max(0, Math.round(diffMinutes(startTo, now))),
      delayMinutes: Math.round(diffMinutes(startAt, ticket.scheduledAt)),
      postId: post.postId,
    });
  }
  return result;
}

/**
 * Сглаживание на экране клиента: не дёргаем цифру, если прогноз
 * изменился меньше чем на `threshold` минут.
 */
export function smoothMinutes(previous: number | null, next: number, threshold = 5): number {
  if (previous === null) return next;
  return Math.abs(next - previous) < threshold ? previous : next;
}
