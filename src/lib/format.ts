/**
 * Форматирование для интерфейса: время в часовом поясе точки, дни, цвета бренда.
 * Работает и на сервере, и в браузере (только Intl).
 */
import type { CSSProperties } from "react";
import { addDaysToKey, localDateKey, parseDateKey, toLocalParts, zonedToUtc } from "@/core/time/zoned";

export type Locale = "ru" | "kk";

/** "14:35" в часовом поясе точки. */
export function fmtTime(iso: string | Date, tz: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("ru-RU", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/*
 * Названия дней и месяцев — свои таблицы, а не Intl: данные kk-KZ есть не во всех
 * браузерах (и отличаются от Node), из-за чего сервер и клиент рисовали бы разное.
 */
const NAMES = {
  ru: {
    wdShort: ["вс", "пн", "вт", "ср", "чт", "пт", "сб"],
    wdLong: ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"],
    monShort: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
    monLong: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  },
  kk: {
    wdShort: ["жс", "дс", "сс", "ср", "бс", "жм", "сб"],
    wdLong: ["жексенбі", "дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі"],
    monShort: ["қаң", "ақп", "нау", "сәу", "мам", "мау", "шіл", "там", "қыр", "қаз", "қар", "жел"],
    monLong: ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"],
  },
} as const;

/** Короткая подпись дня: { weekday: "чт", day: "3 дек" }. */
export function fmtDayShort(dateKey: string, locale: Locale, tz: string): { weekday: string; day: string } {
  const { year, month, day } = parseDateKey(dateKey);
  const p = toLocalParts(zonedToUtc(tz, year, month, day, 12), tz);
  const n = NAMES[locale] ?? NAMES.ru;
  return { weekday: n.wdShort[p.weekday], day: `${p.day} ${n.monShort[p.month - 1]}` };
}

/** Длинная подпись дня: «четверг, 3 декабря» / «3 желтоқсан, бейсенбі». */
export function fmtDayLong(iso: string, locale: Locale, tz: string): string {
  const p = toLocalParts(new Date(iso), tz);
  const n = NAMES[locale] ?? NAMES.ru;
  return locale === "kk"
    ? `${p.day} ${n.monLong[p.month - 1]}, ${n.wdLong[p.weekday]}`
    : `${n.wdLong[p.weekday]}, ${p.day} ${n.monLong[p.month - 1]}`;
}

export function todayKey(tz: string, now = new Date()) {
  return localDateKey(now, tz);
}

export function nextDays(tz: string, count: number, now = new Date()): string[] {
  const today = localDateKey(now, tz);
  return Array.from({ length: count }, (_, i) => addDaysToKey(today, i));
}

/** Текст поверх цвета бренда: чёрный на светлом, белый на тёмном (WCAG-яркость). */
export function onColor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#0E0E10";
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  return lum > 0.4 ? "#0E0E10" : "#FFFFFF";
}

export function pick<T>(locale: Locale | string, ru: T, kk: T | null | undefined): T {
  return locale === "kk" && kk ? kk : ru;
}

export function brandStyle(brand: string): CSSProperties {
  return { ["--brand" as string]: brand, ["--on-brand" as string]: onColor(brand) };
}
