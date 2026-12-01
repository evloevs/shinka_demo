import { describe, expect, it } from "vitest";
import { findRule, formatTenge, quote, type PriceRuleDef, type ServiceDef } from "../pricing/price";

const services: ServiceDef[] = [
  { id: "seasonal", unit: "SET", baseMinutes: 40 },
  { id: "puncture", unit: "WHEEL", baseMinutes: 20, defaultQty: 1 },
];
const rules: PriceRuleDef[] = [
  { serviceId: "seasonal", price: 9000 }, // общее правило
  { serviceId: "seasonal", vehicleType: "CAR", radiusFrom: 13, radiusTo: 15, price: 8000, minutes: 35 },
  { serviceId: "seasonal", vehicleType: "CAR", radiusFrom: 16, radiusTo: 17, price: 10000, minutes: 40 },
  { serviceId: "seasonal", vehicleType: "SUV", radiusFrom: 18, radiusTo: 22, price: 18000, minutes: 60 },
  { serviceId: "seasonal", radiusFrom: 18, radiusTo: 22, price: 15000 },
  { serviceId: "puncture", price: 3000 },
];

describe("прайс", () => {
  it("побеждает самое точное правило", () => {
    expect(findRule(rules, "seasonal", "CAR", 14)?.price).toBe(8000);
    expect(findRule(rules, "seasonal", "SUV", 20)?.price).toBe(18000);
    expect(findRule(rules, "seasonal", "CROSSOVER", 19)?.price).toBe(15000); // только радиус
    expect(findRule(rules, "seasonal", "MINIVAN", 16)?.price).toBe(9000); // общее
  });

  it("смета: сумма и время, количество", () => {
    const q = quote(services, rules, [{ serviceId: "seasonal" }, { serviceId: "puncture", qty: 2 }], "CAR", 16);
    expect(q.total).toBe(10000 + 6000);
    expect(q.minutes).toBe(40 + 40);
    expect(q.approximate).toBe(false);
  });

  it("без радиуса — приблизительная цена по R16", () => {
    const q = quote(services, rules, [{ serviceId: "seasonal" }], "CAR", null);
    expect(q.total).toBe(10000);
    expect(q.approximate).toBe(true);
  });

  it("формат тенге", () => {
    expect(formatTenge(8000)).toBe("8 000 ₸");
    expect(formatTenge(125500)).toBe("125 500 ₸");
  });
});
