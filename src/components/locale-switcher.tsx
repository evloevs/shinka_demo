"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";

const LABELS: Record<AppLocale, string> = { ru: "РУС", kk: "ҚАЗ" };

/** Переключатель RU / ҚАЗ. Язык сохраняется в cookie, URL не меняется. */
export function LocaleSwitcher() {
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  return (
    <div role="group" aria-label="Язык / Тіл" className="inline-flex rounded-full bg-white/10 p-1 text-sm font-semibold">
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={l === locale}
          disabled={pending}
          onClick={() => startTransition(() => router.replace(pathname, { locale: l }))}
          className={`min-h-10 rounded-full px-4 transition-colors ${
            l === locale ? "bg-brand text-ink" : "text-white/70 hover:text-white"
          }`}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  );
}
