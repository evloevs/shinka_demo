/**
 * Телефоны Казахстана: +7 7XX XXX XX XX.
 * Принимаем «8 701 …», «+7(701)…», «701…», возвращаем E.164 "+77011234567".
 */

export interface PhoneResult {
  ok: boolean;
  e164: string;
  display: string;
  error?: "EMPTY" | "TOO_SHORT" | "TOO_LONG" | "NOT_MOBILE";
}

/** Коды мобильных операторов РК: 700–708, 747, 750–751, 760–764, 771, 775–778. */
const MOBILE_PREFIX = /^7(0[0-8]|47|5[01]|6[0-4]|7[15-8])/;

function nationalDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length === 11 && (d.startsWith("8") || d.startsWith("7"))) d = d.slice(1);
  return d;
}

export function parseKzPhone(raw: string): PhoneResult {
  const d = nationalDigits(raw);
  if (!d) return { ok: false, e164: "", display: "", error: "EMPTY" };
  if (d.length < 10) return { ok: false, e164: "", display: formatPhoneInput(raw), error: "TOO_SHORT" };
  if (d.length > 10) return { ok: false, e164: "", display: formatPhoneInput(raw), error: "TOO_LONG" };
  if (!MOBILE_PREFIX.test(d)) return { ok: false, e164: "", display: formatPhoneInput(raw), error: "NOT_MOBILE" };
  return { ok: true, e164: `+7${d}`, display: formatPhone(`+7${d}`) };
}

/** "+77011234567" → "+7 701 123 45 67" */
export function formatPhone(e164: string): string {
  const d = e164.replace(/\D/g, "").slice(1);
  return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8, 10)}`.trim();
}

/** Маска при наборе. Всегда начинается с «+7 ». */
export function formatPhoneInput(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("8") || d.startsWith("7")) {
    // «8701…» или «+7 701…» — первую цифру считаем кодом страны,
    // но «7» в начале может быть и первой цифрой оператора («701…»).
    if (d.length > 10 || d.startsWith("8") || raw.trim().startsWith("+")) d = d.slice(1);
  }
  d = d.slice(0, 10);
  const groups = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean);
  return ["+7", ...groups].join(" ");
}

/** Ссылка WhatsApp: "+77011234567" → "https://wa.me/77011234567" */
export const whatsappLink = (e164: string, text?: string) =>
  `https://wa.me/${e164.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
