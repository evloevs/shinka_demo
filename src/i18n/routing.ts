import { defineRouting } from "next-intl/routing";

/**
 * Язык не попадает в URL (localePrefix: "never"): ссылка /q/raiymbek одна
 * для RU и ҚАЗ — это важно для QR-табличек. Выбор языка хранится в cookie.
 */
export const routing = defineRouting({
  locales: ["ru", "kk"],
  defaultLocale: "ru",
  localePrefix: "never",
  localeCookie: { name: "SHINKA_LOCALE", maxAge: 60 * 60 * 24 * 365 },
});

export type AppLocale = (typeof routing.locales)[number];
