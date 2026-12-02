import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Toaster } from "@/components/ui/sonner";
import { brandStyle, pick, type Locale } from "@/lib/format";
import type { PublicPoint } from "@/server/points/public";
import { Link } from "@/i18n/navigation";

/** Каркас клиентских страниц: светлый «уличный» фон, цвета точки, шапка. */
export function ClientFrame({
  point,
  locale,
  children,
  back,
}: {
  point: PublicPoint;
  locale: Locale;
  children: ReactNode;
  back?: string;
}) {
  const name = pick(locale, point.name, point.nameKk);
  return (
    <div style={brandStyle(point.brandColor)} className="client-theme flex min-h-dvh flex-1 flex-col bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-paper/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 w-full max-w-xl items-center gap-3 px-4">
          <Link href={back ?? `/q/${point.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-xl font-display text-sm font-bold"
              style={{ background: "var(--brand)", color: "var(--on-brand)" }}
              aria-hidden
            >
              {initials(point.name)}
            </span>
            <span className="min-w-0">
              <span className="line-clamp-2 text-[15px] font-bold leading-tight">{name}</span>
              <span className="block truncate text-xs text-ink/55">{point.city}</span>
            </span>
          </Link>
          <LocaleSwitcher tone="light" />
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        {children}
      </div>
      <Toaster position="top-center" richColors closeButton={false} />
    </div>
  );
}

function initials(name: string) {
  const words = name.replace(/[«»"]/g, "").split(/\s+/).filter((w) => w.length > 2);
  return (words.length >= 2 ? words[0][0] + words[words.length - 1][0] : name.slice(0, 2)).toUpperCase();
}
