/**
 * Демо-каталог услуг и прайс. Цены — ориентир по рынку Алматы на сезон 2026
 * (переобувка комплекта, ₸). Для Астаны применяется коэффициент.
 */
import type { PriceUnit, VehicleType } from "../../src/generated/prisma/enums";

export interface CatalogService {
  code: string;
  nameRu: string;
  nameKk: string;
  descRu?: string;
  descKk?: string;
  unit: PriceUnit;
  defaultQty: number;
  baseMinutes: number;
  isBookable: boolean;
}

export const SERVICES: CatalogService[] = [
  {
    code: "seasonal_own",
    nameRu: "Сезонная переобувка",
    nameKk: "Маусымдық шина ауыстыру",
    descRu: "Шиномонтаж + балансировка, шины без дисков",
    descKk: "Шиналарды дискіге орнату + теңгерімдеу",
    unit: "SET",
    defaultQty: 1,
    baseMinutes: 40,
    isBookable: true,
  },
  {
    code: "seasonal_rims",
    nameRu: "Замена колёс на дисках",
    nameKk: "Дискідегі дөңгелектерді ауыстыру",
    descRu: "Снять и поставить готовые колёса",
    descKk: "Дайын дөңгелектерді шешу және орнату",
    unit: "SET",
    defaultQty: 1,
    baseMinutes: 20,
    isBookable: true,
  },
  {
    code: "puncture",
    nameRu: "Ремонт прокола",
    nameKk: "Тесікті жөндеу",
    descRu: "Жгут или латка, цена за колесо",
    descKk: "Жгут немесе жамау, бағасы бір дөңгелекке",
    unit: "WHEEL",
    defaultQty: 1,
    baseMinutes: 20,
    isBookable: true,
  },
  {
    code: "balancing",
    nameRu: "Балансировка",
    nameKk: "Теңгерімдеу",
    descRu: "Цена за колесо",
    descKk: "Бағасы бір дөңгелекке",
    unit: "WHEEL",
    defaultQty: 4,
    baseMinutes: 7,
    isBookable: true,
  },
  {
    code: "rim_repair",
    nameRu: "Правка дисков",
    nameKk: "Дискілерді түзету",
    descRu: "Стальные и литые, цена за диск",
    descKk: "Болат және құйма, бағасы бір дискіге",
    unit: "WHEEL",
    defaultQty: 1,
    baseMinutes: 40,
    isBookable: true,
  },
  {
    code: "storage",
    nameRu: "Хранение шин",
    nameKk: "Шиналарды сақтау",
    descRu: "Комплект на сезон, с мойкой и упаковкой",
    descKk: "Бір маусымға жиынтық, жуу және орау",
    unit: "SET",
    defaultQty: 1,
    baseMinutes: 10,
    isBookable: true,
  },
  {
    code: "other",
    nameRu: "Другое — опишу мастеру",
    nameKk: "Басқа — шеберге айтамын",
    descRu: "Цену назовёт мастер",
    descKk: "Бағасын шебер айтады",
    unit: "ITEM",
    defaultQty: 1,
    baseMinutes: 30,
    isBookable: true,
  },
];

export interface CatalogRule {
  code: string;
  vehicleType?: VehicleType;
  radiusFrom?: number;
  radiusTo?: number;
  price: number;
  minutes?: number;
}

/** Цена переобувки легковой по радиусу (комплект), Алматы. */
const SEASONAL_CAR: [from: number, to: number, price: number, minutes: number][] = [
  [13, 14, 8000, 35],
  [15, 15, 9000, 35],
  [16, 16, 10000, 40],
  [17, 17, 12000, 40],
  [18, 18, 14000, 45],
  [19, 19, 16000, 50],
  [20, 20, 18000, 55],
  [21, 22, 22000, 60],
];

/** Наценка и поправка времени по типу кузова. */
const BODY: Record<VehicleType, { k: number; t: number }> = {
  CAR: { k: 1, t: 1 },
  CROSSOVER: { k: 1.15, t: 1.1 },
  SUV: { k: 1.35, t: 1.25 },
  MINIVAN: { k: 1.3, t: 1.2 },
  TRUCK: { k: 1.8, t: 1.6 },
};

const round500 = (n: number) => Math.round(n / 500) * 500;

export function buildRules(priceK = 1): CatalogRule[] {
  const rules: CatalogRule[] = [];
  const p = (n: number) => round500(n * priceK);

  for (const [vt, { k, t }] of Object.entries(BODY) as [VehicleType, { k: number; t: number }][]) {
    for (const [from, to, price, minutes] of SEASONAL_CAR) {
      rules.push({ code: "seasonal_own", vehicleType: vt, radiusFrom: from, radiusTo: to, price: p(price * k), minutes: Math.round(minutes * t) });
      rules.push({ code: "seasonal_rims", vehicleType: vt, radiusFrom: from, radiusTo: to, price: p(price * k * 0.45), minutes: Math.round(20 * t) });
    }
  }

  rules.push(
    { code: "puncture", price: p(3000) },
    { code: "puncture", radiusFrom: 18, radiusTo: 22, price: p(4000), minutes: 25 },
    { code: "puncture", vehicleType: "TRUCK", price: p(5000), minutes: 30 },
    { code: "balancing", price: p(1500) },
    { code: "balancing", radiusFrom: 18, radiusTo: 22, price: p(2000), minutes: 8 },
    { code: "rim_repair", price: p(6000) },
    { code: "rim_repair", radiusFrom: 17, radiusTo: 18, price: p(8000), minutes: 50 },
    { code: "rim_repair", radiusFrom: 19, radiusTo: 22, price: p(10000), minutes: 60 },
    { code: "storage", price: p(20000) },
    { code: "storage", radiusFrom: 18, radiusTo: 22, price: p(25000) },
    { code: "other", price: 0 },
  );
  return rules;
}
