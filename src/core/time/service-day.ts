import { addDaysToKey, localDateKey, parseHm, toLocalParts } from "./zoned";

/**
 * «Рабочие сутки» точки — к ним привязана нумерация талонов.
 * Номера сбрасываются в resetTime (по умолчанию 00:00) и снова идут с 1.
 *
 * Пример: resetTime = "12:00" → всё, что создано с 12:00 сегодня до 11:59 завтра,
 * относится к сегодняшним суткам.
 */
export function serviceDayKey(date: Date, tz: string, resetTime = "00:00"): string {
  const reset = parseHm(resetTime);
  const p = toLocalParts(date, tz);
  const minutes = p.hour * 60 + p.minute;
  const key = localDateKey(date, tz);
  return minutes < reset ? addDaysToKey(key, -1) : key;
}

/** Код талона для отображения: 7 → "007". */
export function formatTicketNumber(n: number): string {
  return String(n).padStart(3, "0");
}
