import type { VehicleType } from "../types";

/**
 * Прайс: цена и норма времени услуги зависят от типа авто и радиуса.
 * Владелец задаёт правила; побеждает самое точное подходящее правило.
 */

export type PriceUnit = "SET" | "WHEEL" | "ITEM";

export interface ServiceDef {
  id: string;
  unit: PriceUnit;
  /** Норма времени по умолчанию (на единицу), мин. */
  baseMinutes: number;
  /** Количество по умолчанию: комплект — 1, колесо — 4 для переобувки, 1 для прокола. */
  defaultQty?: number;
}

export interface PriceRuleDef {
  serviceId: string;
  vehicleType?: VehicleType | null;
  radiusFrom?: number | null;
  radiusTo?: number | null;
  /** Цена за единицу, ₸. */
  price: number;
  /** Норма времени на единицу, мин. null → baseMinutes услуги. */
  minutes?: number | null;
  priority?: number;
}

export interface QuoteLineInput {
  serviceId: string;
  qty?: number;
}

export interface QuoteLine {
  serviceId: string;
  qty: number;
  unitPrice: number;
  price: number;
  minutes: number;
  /** Цена найдена не по точному правилу (нет радиуса и т.п.). */
  approximate: boolean;
}

export interface Quote {
  lines: QuoteLine[];
  total: number;
  minutes: number;
  approximate: boolean;
}

/** Радиус, который используем, если клиент его не указал. */
export const DEFAULT_RADIUS = 16;

function matches(rule: PriceRuleDef, vehicleType: VehicleType, radius: number): boolean {
  if (rule.vehicleType && rule.vehicleType !== vehicleType) return false;
  if (rule.radiusFrom != null && radius < rule.radiusFrom) return false;
  if (rule.radiusTo != null && radius > rule.radiusTo) return false;
  return true;
}

function specificity(rule: PriceRuleDef): number {
  let s = 0;
  if (rule.vehicleType) s += 1000;
  if (rule.radiusFrom != null || rule.radiusTo != null) {
    const width = (rule.radiusTo ?? 30) - (rule.radiusFrom ?? 10);
    s += 500 - width; // чем уже диапазон, тем точнее
  }
  return s + (rule.priority ?? 0);
}

export function findRule(
  rules: readonly PriceRuleDef[],
  serviceId: string,
  vehicleType: VehicleType,
  radius: number,
): PriceRuleDef | undefined {
  let best: PriceRuleDef | undefined;
  let bestScore = -Infinity;
  for (const r of rules) {
    if (r.serviceId !== serviceId || !matches(r, vehicleType, radius)) continue;
    const score = specificity(r);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

export function quote(
  services: readonly ServiceDef[],
  rules: readonly PriceRuleDef[],
  input: readonly QuoteLineInput[],
  vehicleType: VehicleType,
  radius: number | null | undefined,
): Quote {
  const r = radius ?? DEFAULT_RADIUS;
  const lines: QuoteLine[] = input.map((item) => {
    const service = services.find((s) => s.id === item.serviceId);
    if (!service) throw new Error(`Неизвестная услуга: ${item.serviceId}`);
    const qty = Math.max(1, Math.round(item.qty ?? service.defaultQty ?? 1));
    const rule = findRule(rules, service.id, vehicleType, r);
    const unitPrice = rule?.price ?? 0;
    const unitMinutes = rule?.minutes ?? service.baseMinutes;
    return {
      serviceId: service.id,
      qty,
      unitPrice,
      price: unitPrice * qty,
      minutes: unitMinutes * qty,
      approximate: !rule || radius == null,
    };
  });
  return {
    lines,
    total: lines.reduce((s, l) => s + l.price, 0),
    minutes: lines.reduce((s, l) => s + l.minutes, 0),
    approximate: lines.some((l) => l.approximate),
  };
}

/** 8000 → "8 000 ₸" (неразрывные пробелы, чтобы сумма не переносилась). */
export function formatTenge(amount: number): string {
  const n = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n} ₸`;
}
