import type { TicketState } from "../types";

export interface SpeedOptions {
  /** Вес нового наблюдения в скользящем среднем. */
  alpha: number;
  /** «Сила» априорного значения 1.0, в машинах. */
  priorWeight: number;
  min: number;
  max: number;
}

export const DEFAULT_SPEED: SpeedOptions = { alpha: 0.3, priorWeight: 3, min: 0.6, max: 1.8 };

/**
 * Коэффициент фактической скорости работы за сегодня:
 * 1.0 — работают по нормативу, 1.3 — на 30% медленнее.
 * Экспоненциальное скользящее среднее отношения факт/план,
 * пока мало данных — плавно смешивается с 1.0.
 */
export function speedFactor(tickets: readonly TicketState[], opts: SpeedOptions = DEFAULT_SPEED): number {
  const done = tickets
    .filter((t) => t.status === "DONE" && t.startedAt && t.finishedAt && t.plannedMinutes > 0)
    .sort((a, b) => a.finishedAt!.getTime() - b.finishedAt!.getTime());
  if (done.length === 0) return 1;

  let ewma = 1;
  let first = true;
  for (const t of done) {
    const actual = (t.finishedAt!.getTime() - t.startedAt!.getTime()) / 60000;
    const ratio = Math.min(3, Math.max(0.3, actual / t.plannedMinutes)); // отсекаем выбросы
    ewma = first ? ratio : opts.alpha * ratio + (1 - opts.alpha) * ewma;
    first = false;
  }
  const n = done.length;
  const blended = 1 + ((ewma - 1) * n) / (n + opts.priorWeight);
  return Math.min(opts.max, Math.max(opts.min, blended));
}
