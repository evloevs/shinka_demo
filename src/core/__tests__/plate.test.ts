import { describe, expect, it } from "vitest";
import { cleanPlate, formatPlateInput, maskPlate, parsePlate } from "../vehicle/plate";

describe("госномер РК", () => {
  it.each([
    ["123 ABC 02", "123ABC02", "123 ABC 02"],
    ["123abc02", "123ABC02", "123 ABC 02"],
    ["123 АВС 02", "123ABC02", "123 ABC 02"], // кириллица
    [" 777-кхм-01 ", "777KXM01", "777 KXM 01"],
    ["450 AB 15", "450AB15", "450 AB 15"], // юрлицо
  ])("%s → %s", (raw, canonical, display) => {
    const r = parsePlate(raw);
    expect(r.ok).toBe(true);
    expect(r.kind).toBe("KZ");
    expect(r.canonical).toBe(canonical);
    expect(r.display).toBe(display);
  });

  it("регион вне 01–20 — ошибка", () => {
    expect(parsePlate("123 ABC 21").error).toBe("BAD_REGION");
    expect(parsePlate("123 ABC 00").error).toBe("BAD_REGION");
  });

  it("неполный номер", () => {
    expect(parsePlate("123 AB").error).toBe("TOO_SHORT");
    expect(parsePlate("").error).toBe("EMPTY");
  });

  it("иностранный номер разрешён только явно", () => {
    expect(parsePlate("A123BC 777").ok).toBe(false);
    const r = parsePlate("а123вс 777", true);
    expect(r).toMatchObject({ ok: true, kind: "OTHER", canonical: "A123BC777" });
  });

  it("кириллица нормализуется", () => {
    expect(cleanPlate("ехм")).toBe("EXM");
  });

  it("маска при наборе", () => {
    expect(formatPlateInput("1")).toBe("1");
    expect(formatPlateInput("123a")).toBe("123 A");
    expect(formatPlateInput("123abc0")).toBe("123 ABC 0");
    expect(formatPlateInput("123abc025")).toBe("123 ABC 02");
    expect(formatPlateInput("12a")).toBe("12"); // буква до трёх цифр отбрасывается
    expect(formatPlateInput("123ab02")).toBe("123 AB 02");
  });

  it("частичное скрытие для публичных экранов", () => {
    expect(maskPlate("123 ABC 02")).toBe("•23 ABC 02");
  });
});
