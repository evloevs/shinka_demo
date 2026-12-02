import { connection } from "next/server";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localHm } from "@/core";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";
import { onColor } from "@/lib/format";
import { db } from "@/server/db";
import { loadPointQueue } from "@/server/queue/snapshot";

/**
 * Временная главная этапа 1: показывает, что БД, ядро очереди и i18n
 * работают вместе. На этапе 4 здесь будет лендинг продукта.
 */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
      <header className="flex items-center justify-between gap-4">
        <span className="font-display text-2xl font-bold tracking-tight">
          Shin<span className="text-brand">ka</span>
        </span>
        <LocaleSwitcher />
      </header>

      <section className="flex flex-col gap-3">
        <h1 className="font-display text-3xl font-bold leading-tight sm:text-5xl">{t("title")}</h1>
        <p className="max-w-xl text-lg text-white/70">{t("subtitle")}</p>
      </section>

      <section className="flex flex-col gap-4">
        <p className="text-sm uppercase tracking-wider text-white/50">{t("stage")}</p>
        <Suspense fallback={<PointsSkeleton />}>
          <Points />
        </Suspense>
      </section>
    </main>
  );
}

async function Points() {
  await connection(); // очередь — всегда живые данные, не пререндерим
  const points = await db.point.findMany({ select: { slug: true }, orderBy: { createdAt: "asc" } });
  const queues = await Promise.all(points.map((p) => loadPointQueue(p.slug)));
  const t = await getTranslations();

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {queues.map((q) => {
        if (!q) return null;
        const { point, summary } = q;
        return (
          <li
            key={point.id}
            className="flex flex-col gap-5 rounded-3xl bg-white p-5 text-ink shadow-xl"
            style={{ borderTop: `8px solid ${point.brandColor}` }}
          >
            <div>
              <h2 className="text-xl font-bold">{point.name}</h2>
              <p className="text-sm text-black/60">
                {point.city}, {point.address}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3">
              <Stat label={t("home.inQueue")} value={t("common.cars", { count: summary.waiting })} />
              <Stat label={t("home.inService")} value={t("common.cars", { count: summary.inService })} />
              <Stat
                label={t("home.activePosts")}
                value={`${summary.activePosts} / ${t("common.posts", { count: summary.totalPosts })}`}
              />
              <Stat
                label={t("home.wait")}
                value={
                  summary.waiting === 0
                    ? t("home.noWait")
                    : `${t("common.minutesShort", { count: summary.firstWait })} – ${t("common.minutesShort", { count: summary.lastInQueueWait })}`
                }
              />
            </dl>
            <Link
              href={`/q/${point.slug}`}
              className="flex h-14 items-center justify-center rounded-2xl font-bold"
              style={{ background: point.brandColor, color: onColor(point.brandColor) }}
            >
              {t("home.open")} →
            </Link>
            <p className="rounded-2xl bg-black/5 px-4 py-3 text-sm">
              {t("home.nextFree")}: <b>{summary.nextSlot ?? t("home.closed")}</b>
              <span className="text-black/50"> · {localHm(new Date(), point.timezone)} {point.timezone}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-black/5 px-4 py-3">
      <dt className="text-xs uppercase tracking-wide text-black/50">{label}</dt>
      <dd className="text-lg font-bold">{value}</dd>
    </div>
  );
}

function PointsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="h-72 animate-pulse rounded-3xl bg-white/10" />
      ))}
    </div>
  );
}
