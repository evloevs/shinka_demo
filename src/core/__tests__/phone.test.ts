import { describe, expect, it } from "vitest";
import { formatPhoneInput, parseKzPhone, whatsappLink } from "../phone/kz-phone";

describe("телефон РК", () => {
  it.each(["+7 701 123 45 67", "87011234567", "7011234567", "+7(701)123-45-67"])("%s", (raw) => {
    const r = parseKzPhone(raw);
    expect(r.ok).toBe(true);
    expect(r.e164).toBe("+77011234567");
    expect(r.display).toBe("+7 701 123 45 67");
  });

  it("городской номер — не мобильный", () => {
    expect(parseKzPhone("+7 727 123 45 67").error).toBe("NOT_MOBILE");
  });

  it("короткий номер", () => {
    expect(parseKzPhone("+7 701 12").error).toBe("TOO_SHORT");
  });

  it("маска ввода", () => {
    expect(formatPhoneInput("8701")).toBe("+7 701");
    expect(formatPhoneInput("+7701123")).toBe("+7 701 123");
    expect(formatPhoneInput("7011234567")).toBe("+7 701 123 45 67");
  });

  it("ссылка WhatsApp", () => {
    expect(whatsappLink("+77011234567")).toBe("https://wa.me/77011234567");
  });
});
