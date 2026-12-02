"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";

const LABELS: Record<AppLocale, string> = { ru: "РУС", kk: "ҚАЗ" };

/** Переключатель RU / ҚАЗ. Язык сохраняется в cookie, URL не меняется. */
export function LocaleSwitcher({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  return (
    <div
      role="group"
      aria-label="Язык / Тіл"
      className={`inline-flex rounded-full p-1 text-sm font-semibold ${tone === "dark" ? "bg-white/10" : "bg-black/[0.06]"}`}
    >
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={l === locale}
          disabled={pending}
          onClick={() => startTransition(() => router.replace(pathname, { locale: l }))}
          className={`min-h-10 rounded-full px-4 transition-colors ${
            l === locale
              ? tone === "dark"
                ? "bg-brand text-ink"
                : "bg-ink text-white"
              : tone === "dark"
                ? "text-white/70 hover:text-white"
                : "text-ink/60 hover:text-ink"
          }`}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  );
}
