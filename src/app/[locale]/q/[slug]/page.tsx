import { ArrowRight, MapPin, MessageCircle, Phone, Ticket as TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientFrame } from "@/components/client/frame";
import { LiveRefresh } from "@/components/client/live-refresh";
import { PlateBadge } from "@/components/client/plate";
import { whatsappLink } from "@/core/phone/kz-phone";
import { Link } from "@/i18n/navigation";
import { fmtDayLong, fmtDayShort, fmtTime, pick, todayKey, type Locale } from "@/lib/format";
import { getDeviceId } from "@/server/auth/device";
import { getPointBySlug, toPublicPoint } from "@/server/points/public";
import { getDaySlots } from "@/server/queue/availability";
import { expireTickets, loadQueueState } from "@/server/queue/state";
import { findDeviceTickets } from "@/server/tickets/client-service";
import { toLocalParts, type WeekSchedule } from "@/core";

export async function generateMetadata({ params }: PageProps<"/[locale]/q/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const point = await getPointBySlug(slug);
  return { title: point ? `${point.name} — запись` : "Shinka" };
}

export default function PointPage({ params }: PageProps<"/[locale]/q/[slug]">) {
  return (
    <Suspense fallback={<PointSkeleton />}>
      <PointContent params={params} />
    </Suspense>
  );
}

async function PointContent({ params }: { params: PageProps<"/[locale]/q/[slug]">["params"] }) {
  await connection(); // живые данные очереди — всегда на момент запроса
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);
  const point = await getPointBySlug(slug);
  if (!point) notFound();

  const now = new Date();
  await expireTickets(point.id, now);
  const [state, deviceId, t] = await Promise.all([loadQueueState(point.id, now), getDeviceId(), getTranslations()]);
  const myTickets = await findDeviceTickets(point.id, deviceId);
  const today = todayKey(point.timezone, now);
  const slotsToday = await getDaySlots(point, today, 40, "ONLINE", now);
  const nextSlot = slotsToday.slots.find((s) => s.available);
  const pub = toPublicPoint(point);

  const waiting = state.estimate.waitingCount;
  const inService = state.tickets.filter((x) => x.status === "IN_SERVICE" || x.status === "CALLED").length;
  const hours = point.workingHours as unknown as WeekSchedule;
  const hoursToday = hours[toLocalParts(now, point.timezone).weekday];
  const allSame = Object.values(hours).every((h) => h && hoursToday && h.open === hoursToday.open && h.close === hoursToday.close);

  return (
    <ClientFrame point={pub} locale={locale}>
      <LiveRefresh slug={slug} />

      <div className="flex flex-col gap-4 pt-5">
        {myTickets.map((tk) => (
          <Link
            key={tk.token}
            href={`/q/${slug}/t/${tk.token}`}
            className="tap flex items-center gap-4 rounded-[26px] p-4 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.35)]"
            style={{ background: "var(--brand)", color: "var(--on-brand)" }}
          >
            <span className="grid size-14 place-items-center rounded-2xl bg-black/10">
              <TicketIcon className="size-7" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold opacity-80">{t("point.yourTicket")}</span>
              <span className="block font-display text-2xl font-bold">
                №{tk.number} ·{" "}
                {todayKey(point.timezone, tk.scheduledAt) !== today &&
                  `${fmtDayShort(todayKey(point.timezone, tk.scheduledAt), locale, point.timezone).day}, `}
                {fmtTime(tk.scheduledAt, point.timezone)}
              </span>
            </span>
            <ArrowRight className="size-6" />
          </Link>
        ))}

        <section className="overflow-hidden rounded-[30px] bg-ink text-white">
          <div className="flex items-center justify-between px-5 pt-5">
            <h1 className="text-sm font-semibold uppercase tracking-[0.12em] text-white/60">{t("point.queueNow")}</h1>
            <span className="flex items-center gap-2 text-xs text-white/60">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex size-2.5 rounded-full bg-emerald-400" />
              </span>
              {t("point.liveShort")}
            </span>
          </div>
          <dl className="grid grid-cols-3 gap-px px-5 pb-5 pt-3">
            <Stat value={waiting} label={t("point.inQueue")} accent />
            <Stat value={inService} label={t("point.inService")} />
            <Stat value={`${state.estimate.activePosts}/${state.posts.length}`} label={t("point.posts")} />
          </dl>
          <div className="flex items-center justify-between gap-3 bg-white/[0.06] px-5 py-4">
            <span className="text-sm text-white/70">{t("point.nextFree")}</span>
            <span className="font-display text-lg font-bold" style={{ color: "var(--brand)" }}>
              {point.mode === "CLOSED"
                ? t("point.closed")
                : nextSlot
                  ? `${t("point.today")} ${nextSlot.hm}`
                  : t("point.noSlotsToday")}
            </span>
          </div>
        </section>

        {point.mode === "CLOSED" ? (
          <div className="rounded-[26px] bg-white p-5 text-center">
            <p className="text-xl font-bold">{t("point.closed")}</p>
            {point.closedMessage && <p className="mt-1 text-ink/70">{point.closedMessage}</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Link
              href={`/q/${slug}/book`}
              className="tap flex h-[72px] items-center justify-center gap-3 rounded-[24px] font-display text-xl font-bold shadow-[0_12px_30px_-12px_var(--brand)]"
              style={{ background: "var(--brand)", color: "var(--on-brand)" }}
            >
              {t("point.book")}
              <ArrowRight className="size-6" />
            </Link>
            <p className="text-center text-sm text-ink/55">{t("point.bookHint")}</p>
          </div>
        )}

        <ol className="grid gap-2 rounded-[26px] bg-white p-5">
          {[t("point.how1"), t("point.how2"), t("point.how3")].map((step, i) => (
            <li key={i} className="flex items-center gap-3 text-[15px]">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink font-display text-sm font-bold text-white">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>

        <section className="rounded-[26px] bg-white p-5">
          <p className="flex items-start gap-2 text-[15px]">
            <MapPin className="mt-0.5 size-5 shrink-0 text-ink/50" />
            {pick(locale, point.address, point.addressKk)}
          </p>
          {hoursToday && (
            <p className="mt-2 pl-7 text-sm text-ink/60">
              {t("point.hours")}: {allSame ? t("point.everyDay", { open: hoursToday.open, close: hoursToday.close }) : `${hoursToday.open}–${hoursToday.close}`}
            </p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {point.phone && <ContactButton href={`tel:${point.phone}`} icon={<Phone className="size-5" />} label={t("point.call")} />}
            {point.whatsapp && (
              <ContactButton href={whatsappLink(point.whatsapp)} icon={<MessageCircle className="size-5" />} label={t("point.whatsapp")} external />
            )}
            {point.twoGisUrl && <ContactButton href={point.twoGisUrl} icon={<MapPin className="size-5" />} label={t("point.route")} external />}
          </div>
        </section>

        {myTickets.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 opacity-70">
            {myTickets.map((tk) => (
              <PlateBadge key={tk.token} display={tk.plateDisplay} size="sm" />
            ))}
          </div>
        )}
        <p className="text-center text-xs text-ink/40 first-letter:uppercase">
          {fmtDayLong(now.toISOString(), locale, point.timezone)} · {t("point.live")}
        </p>
      </div>
    </ClientFrame>
  );
}

function Stat({ value, label, accent }: { value: number | string; label: string; accent?: boolean }) {
  return (
    <div className="flex flex-col">
      <dd className="font-display text-[44px] font-bold leading-none" style={accent ? { color: "var(--brand)" } : undefined}>
        {value}
      </dd>
      <dt className="mt-1.5 text-[13px] leading-tight text-white/60">{label}</dt>
    </div>
  );
}

function ContactButton({ href, icon, label, external }: { href: string; icon: React.ReactNode; label: string; external?: boolean }) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="tap flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-paper px-2 text-center text-[13px] font-semibold leading-tight"
    >
      {icon}
      {label}
    </a>
  );
}

function PointSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col gap-4 bg-[#f2f1ec] px-4 pt-20">
      <div className="mx-auto h-56 w-full max-w-xl animate-pulse rounded-[30px] bg-black/10" />
      <div className="mx-auto h-[72px] w-full max-w-xl animate-pulse rounded-[24px] bg-black/10" />
      <div className="mx-auto h-40 w-full max-w-xl animate-pulse rounded-[26px] bg-black/[0.06]" />
    </div>
  );
}
