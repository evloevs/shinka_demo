import { describe, expect, it } from "vitest";
import { formatTicketNumber, serviceDayKey } from "../time/service-day";
import { atLocalMinutes, localHm, toLocalParts } from "../time/zoned";
import { T, TZ } from "./helpers";

describe("время точки", () => {
  it("Алматы — UTC+5", () => {
    expect(atLocalMinutes("2026-12-01", 9 * 60, TZ).toISOString()).toBe("2026-12-01T04:00:00.000Z");
    expect(localHm(new Date("2026-12-01T09:35:00Z"), TZ)).toBe("14:35");
    expect(toLocalParts(T("10:00"), TZ).weekday).toBe(2); // вторник
  });

  it("номера сбрасываются в полночь по умолчанию", () => {
    expect(serviceDayKey(T("00:05"), TZ)).toBe("2026-12-01");
    expect(serviceDayKey(new Date("2026-11-30T18:59:00Z"), TZ)).toBe("2026-11-30"); // 23:59 местного
  });

  it("можно сбрасывать в 12:00", () => {
    expect(serviceDayKey(T("11:59"), TZ, "12:00")).toBe("2026-11-30");
    expect(serviceDayKey(T("12:00"), TZ, "12:00")).toBe("2026-12-01");
  });

  it("номер талона", () => {
    expect(formatTicketNumber(7)).toBe("007");
    expect(formatTicketNumber(1234)).toBe("1234");
  });
});
