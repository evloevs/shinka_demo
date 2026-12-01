/**
 * Госномера Республики Казахстан.
 *
 * Современный формат (с 2012 г.):
 *   физлица:  123 ABC 02   — 3 цифры, 3 буквы, код региона
 *   юрлица:   123 AB 02    — 3 цифры, 2 буквы, код региона
 * Код региона 01–20.
 *
 * Пользователи вводят как угодно: кириллицей («123 АВС 02»), без пробелов,
 * в нижнем регистре. Нормализуем к канонической латинской форме "123ABC02".
 * Иностранные и старые номера разрешены как "OTHER" — хранятся как ввели (очищенные).
 */

/** Кириллица, похожая на латиницу, + казахские буквы, которые встречаются при опечатках. */
const CYR_TO_LAT: Record<string, string> = {
  А: "A", В: "B", Е: "E", Ё: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P",
  С: "C", Т: "T", У: "Y", Х: "X", І: "I", Ү: "Y", Ұ: "Y", Қ: "K", Ң: "H", Ө: "O",
};

export type PlateKind = "KZ" | "OTHER";

export interface PlateResult {
  ok: boolean;
  kind: PlateKind;
  /** Каноническая форма без пробелов: "123ABC02". */
  canonical: string;
  /** Форма для показа: "123 ABC 02". */
  display: string;
  region?: string;
  error?: "EMPTY" | "TOO_SHORT" | "TOO_LONG" | "BAD_REGION" | "BAD_FORMAT";
}

const KZ_RE = /^(\d{3})([A-Z]{2,3})(\d{2})$/;

/** Только буквы/цифры, верхний регистр, кириллица → латиница. */
export function cleanPlate(raw: string): string {
  return raw
    .toUpperCase()
    .split("")
    .map((ch) => CYR_TO_LAT[ch] ?? ch)
    .join("")
    .replace(/[^A-Z0-9А-ЯЁ]/g, "");
}

export function isValidKzRegion(region: string): boolean {
  const n = Number(region);
  return /^\d{2}$/.test(region) && n >= 1 && n <= 20;
}

/**
 * Разбор номера.
 * @param allowOther разрешить иностранный/старый номер (ввод «вручную»).
 */
export function parsePlate(raw: string, allowOther = false): PlateResult {
  const clean = cleanPlate(raw);
  if (!clean) return { ok: false, kind: "KZ", canonical: "", display: "", error: "EMPTY" };

  const m = KZ_RE.exec(clean);
  if (m) {
    const [, digits, letters, region] = m;
    const display = `${digits} ${letters} ${region}`;
    if (!isValidKzRegion(region)) {
      return { ok: false, kind: "KZ", canonical: clean, display, region, error: "BAD_REGION" };
    }
    return { ok: true, kind: "KZ", canonical: clean, display, region };
  }

  if (allowOther) {
    if (clean.length < 3) return { ok: false, kind: "OTHER", canonical: clean, display: clean, error: "TOO_SHORT" };
    if (clean.length > 12) return { ok: false, kind: "OTHER", canonical: clean, display: clean, error: "TOO_LONG" };
    return { ok: true, kind: "OTHER", canonical: clean, display: raw.trim().toUpperCase().replace(/\s+/g, " ") };
  }

  if (clean.length < 7) return { ok: false, kind: "KZ", canonical: clean, display: formatPlateInput(raw), error: "TOO_SHORT" };
  if (clean.length > 8) return { ok: false, kind: "KZ", canonical: clean, display: formatPlateInput(raw), error: "TOO_LONG" };
  return { ok: false, kind: "KZ", canonical: clean, display: formatPlateInput(raw), error: "BAD_FORMAT" };
}

/**
 * Маска при наборе: «123abc0» → «123 ABC 0».
 * Цифры → буквы → цифры, пробелы ставятся автоматически, лишнее отбрасывается.
 */
export function formatPlateInput(raw: string): string {
  const clean = cleanPlate(raw);
  let digits = "";
  let letters = "";
  let region = "";
  for (const ch of clean) {
    const isDigit = ch >= "0" && ch <= "9";
    if (letters.length === 0) {
      // фаза 1: три цифры
      if (isDigit && digits.length < 3) digits += ch;
      else if (!isDigit && digits.length === 3) letters += ch;
    } else if (region.length === 0) {
      // фаза 2: 2–3 буквы
      if (!isDigit && letters.length < 3) letters += ch;
      else if (isDigit && letters.length >= 2) region += ch;
    } else if (isDigit && region.length < 2) {
      // фаза 3: код региона
      region += ch;
    }
  }
  return [digits, letters, region].filter(Boolean).join(" ");
}

/** Частично скрытый номер для публичных экранов: "123 ABC 02" → "•23 ABC 02". */
export function maskPlate(display: string): string {
  const parts = display.split(" ");
  if (parts.length === 3 && /^\d{3}$/.test(parts[0])) {
    return `•${parts[0].slice(1)} ${parts[1]} ${parts[2]}`;
  }
  if (display.length <= 4) return display;
  return "•".repeat(Math.max(1, display.length - 4)) + display.slice(-4);
}
