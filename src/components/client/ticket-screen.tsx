"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  BellRing,
  Car,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  RotateCcw,
  SkipForward,
  Star,
  Volume2,
  Wrench,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { whatsappLink } from "@/core/phone/kz-phone";
import { formatTenge } from "@/core/pricing/price";
import { useQueueStream } from "@/hooks/use-queue-stream";
import { Link } from "@/i18n/navigation";
import {
  CALL_VIBRATION,
  isAudioUnlocked,
  keepScreenOn,
  playCallChime,
  playSoftChime,
  unlockAudio,
  vibrate,
} from "@/lib/alerts";
import { fmtDayLong, fmtTime, pick, todayKey, type Locale } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TicketView } from "@/server/tickets/client-service";
import { PlateBadge } from "./plate";
import { QueueLane } from "./queue-lane";

type Status = TicketView["ticket"]["status"];
const WAITING: Status[] = ["BOOKED", "ARRIVED"];

// ───────────────────────── данные в реальном времени ─────────────────────────

function useLiveTicket(initial: TicketView) {
  const [view, setView] = useState(initial);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const inflight = useRef(false);
  const token = initial.ticket.token;

  const refetch = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const res = await fetch(`/api/v1/tickets/${token}`, { cache: "no-store" });
      if (res.ok) {
        setView(await res.json());
        setUpdatedAt(new Date());
      }
    } catch {
      // нет сети — следующий цикл опроса попробует снова
    } finally {
      inflight.current = false;
    }
  }, [token]);

  const status = useQueueStream(initial.point.slug, { onChange: () => void refetch() });

  const act = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch(`/api/v1/tickets/${token}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw data.error ?? { code: "DEFAULT" };
      setView(data);
      setUpdatedAt(new Date());
    },
    [token],
  );

  return { view, status, updatedAt, act };
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

// ───────────────────────── экран ─────────────────────────

export function TicketScreen({ initial }: { initial: TicketView }) {
  const t = useTranslations("ticket");
  const tc = useTranslations();
  const locale = useLocale() as Locale;
  const { view, status: stream, updatedAt, act } = useLiveTicket(initial);
  const { ticket, live, point } = view;
  const tz = point.timezone;

  const [drawer, setDrawer] = useState<null | "away" | "defer" | "cancel">(null);
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [ackedCall, setAckedCall] = useState(0);
  const [returnAlerted, setReturnAlerted] = useState(false);

  const isWaiting = WAITING.includes(ticket.status);
  const called = ticket.status === "CALLED" && ackedCall !== ticket.callCount;

  // Сохраняем ссылку на талон: повторный скан QR или открытие сайта вернёт сюда.
  useEffect(() => {
    try {
      const key = `shinka:tickets:${point.slug}`;
      const list: string[] = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (!list.includes(ticket.token)) localStorage.setItem(key, JSON.stringify([ticket.token, ...list].slice(0, 5)));
    } catch {}
  }, [point.slug, ticket.token]);

  // Звук можно включить только после касания — делаем это при первом же касании экрана.
  useEffect(() => {
    const onTouch = () => void unlockAudio().then((ok) => ok && setSoundOn(true));
    window.addEventListener("pointerdown", onTouch, { once: true });
    return () => window.removeEventListener("pointerdown", onTouch);
  }, []);

  // Не гасим экран, когда очередь близко или клиента вызывают.
  const wantAwake = (isWaiting && live.soon) || ticket.status === "CALLED";
  useEffect(() => {
    if (!wantAwake) return;
    let release = () => {};
    keepScreenOn().then((r) => (release = r));
    return () => release();
  }, [wantAwake]);

  // «Я отъехал»: сигнал, когда перед клиентом осталось N машин.
  const needReturn = ticket.away && ticket.notifyAhead != null && live.ahead != null && live.ahead <= ticket.notifyAhead;
  useEffect(() => {
    if (!needReturn || returnAlerted) return;
    playSoftChime();
    setTimeout(playSoftChime, 900);
    vibrate([300, 150, 300]);
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- сигнал срабатывает один раз */
    setReturnAlerted(true);
  }, [needReturn, returnAlerted]);

  const run = async (body: Record<string, unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await act(body);
      after?.();
    } catch (e) {
      const err = e as { code?: string; details?: { reason?: string; max?: number } };
      const code = err.details?.reason === "LAST_IN_QUEUE" ? "LAST_IN_QUEUE" : err.code;
      const known = ["SKIP_LIMIT", "ACTION_NOT_ALLOWED", "LAST_IN_QUEUE"];
      toast.error(t(`errors.${known.includes(code ?? "") ? code : "DEFAULT"}`, { max: err.details?.max ?? point.skipAheadMax }));
    } finally {
      setBusy(false);
      setDrawer(null);
    }
  };

  const behind = live.ahead != null ? live.waiting - live.ahead - 1 : 0;
  const isToday = live.isToday && todayKey(tz) === todayKey(tz, new Date(ticket.scheduledAt));

  return (
    <div className="flex flex-col gap-4 pb-6 pt-5">
      {/* ── Талон ── */}
      <TicketHero view={view} />

      {/* ── Состояние ── */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={ticket.status + (live.soon ? "-soon" : "")}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
        >
          {isWaiting && isToday && <WaitingPanel view={view} />}
          {isWaiting && !isToday && (
            <Panel>
              <p className="text-2xl font-bold">{t("futureTitle")}</p>
              <p className="mt-1 text-[17px] first-letter:uppercase">{fmtDayLong(ticket.scheduledAt, locale, tz)}, {fmtTime(ticket.scheduledAt, tz)}</p>
              <p className="mt-3 text-ink/60">{t("futureText")}</p>
            </Panel>
          )}
          {ticket.status === "CALLED" && <CalledPanel view={view} onShow={() => setAckedCall(0)} />}
          {ticket.status === "IN_SERVICE" && <InServicePanel view={view} />}
          {ticket.status === "DONE" && <DonePanel view={view} onRate={(rating, feedback) => run({ action: "rate", rating, feedback })} />}
          {(ticket.status === "CANCELLED" || ticket.status === "NO_SHOW") && (
            <Panel>
              <p className="text-2xl font-bold">{ticket.status === "CANCELLED" ? t("cancelledTitle") : t("noShowTitle")}</p>
              {ticket.status === "NO_SHOW" && <p className="mt-1 text-ink/65">{t("noShowText")}</p>}
              <Link
                href={`/q/${point.slug}/book`}
                className="tap mt-4 flex h-16 items-center justify-center rounded-[20px] font-display text-lg font-bold"
                style={{ background: "var(--brand)", color: "var(--on-brand)" }}
              >
                {t("bookAgain")}
              </Link>
            </Panel>
          )}
        </motion.div>
      </AnimatePresence>

      {/* ── Звук ── */}
      {isWaiting && isToday && (
        <button
          type="button"
          onClick={async () => {
            const ok = await unlockAudio();
            setSoundOn(ok || isAudioUnlocked());
            playSoftChime();
            vibrate(80);
          }}
          className={cn(
            "tap flex items-center gap-3 rounded-[20px] px-4 py-3 text-left text-[15px] font-semibold",
            soundOn ? "bg-emerald-50 text-emerald-800" : "bg-amber-100 text-amber-950",
          )}
        >
          {soundOn ? <Volume2 className="size-5 shrink-0" /> : <BellRing className="size-5 shrink-0 animate-pulse" />}
          {soundOn ? t("soundOn") : t("sound")}
        </button>
      )}

      {/* ── Действия ── */}
      {isWaiting && (
        <div className="grid grid-cols-2 gap-2">
          {ticket.status === "BOOKED" && isToday && (
            <ActionButton primary className="col-span-2" disabled={busy} onClick={() => run({ action: "arrive" })} icon={<MapPin className="size-6" />}>
              {t("arrive")}
            </ActionButton>
          )}
          {ticket.status === "ARRIVED" && (
            <div className="col-span-2 flex items-center gap-3 rounded-[20px] bg-emerald-600 px-4 py-4 text-white">
              <CheckCircle2 className="size-6 shrink-0" />
              <span className="text-[17px] font-bold">{t("arrived")}</span>
            </div>
          )}
          {isToday &&
            (ticket.away ? (
              <ActionButton disabled={busy} onClick={() => run({ action: "back" }, () => setReturnAlerted(false))} icon={<RotateCcw className="size-5" />}>
                {t("back")}
              </ActionButton>
            ) : (
              <ActionButton disabled={busy} onClick={() => setDrawer("away")} icon={<Car className="size-5" />}>
                {t("away")}
              </ActionButton>
            ))}
          {isToday && (
            <ActionButton
              disabled={busy || ticket.skipCount >= point.skipAheadMax || behind <= 0}
              onClick={() => setDrawer("defer")}
              icon={<SkipForward className="size-5" />}
            >
              {t("defer")}
            </ActionButton>
          )}
          <ActionButton className="col-span-2 min-h-14" danger disabled={busy} onClick={() => setDrawer("cancel")} icon={<X className="size-5" />}>
            {t("cancel")}
          </ActionButton>
        </div>
      )}
      {ticket.away && isWaiting && ticket.notifyAhead && (
        <p className="-mt-1 text-center text-sm text-ink/60">{t("awayActive", { count: ticket.notifyAhead })}</p>
      )}

      {/* ── Связь ── */}
      <section className="rounded-[26px] bg-white p-4">
        <p className="mb-3 px-1 text-sm font-semibold text-ink/55">{t("contacts")}</p>
        <div className="grid grid-cols-3 gap-2">
          {point.phone && <Contact href={`tel:${point.phone}`} icon={<Phone className="size-5" />} label={tc("point.call")} />}
          {point.whatsapp && (
            <Contact
              href={whatsappLink(point.whatsapp, `${t("label")} №${ticket.number}, ${ticket.plateDisplay}`)}
              icon={<MessageCircle className="size-5" />}
              label={tc("point.whatsapp")}
              external
            />
          )}
          {point.twoGisUrl && <Contact href={point.twoGisUrl} icon={<MapPin className="size-5" />} label={tc("point.route")} external />}
        </div>
      </section>

      {/* ── Услуги ── */}
      <section className="rounded-[26px] bg-white p-5">
        <p className="mb-2 text-sm font-semibold text-ink/55">{t("services")}</p>
        <ul className="flex flex-col gap-1.5">
          {ticket.items.map((i, idx) => (
            <li key={idx} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span>
                {pick(locale, i.nameRu, i.nameKk)}
                {i.qty > 1 && <span className="text-ink/50"> × {i.qty}</span>}
              </span>
              <span className="font-semibold">{i.price ? formatTenge(i.price) : "—"}</span>
            </li>
          ))}
        </ul>
        {ticket.status !== "DONE" && (
          <div className="mt-3 flex items-baseline justify-between border-t border-black/[0.07] pt-3">
            <span className="text-sm text-ink/55">{t("estimate")}</span>
            <span className="font-display text-lg font-bold">{formatTenge(ticket.estimatedTotal)}</span>
          </div>
        )}
        {ticket.note && <p className="mt-3 rounded-xl bg-paper p-3 text-sm text-ink/70">{ticket.note}</p>}
      </section>

      {/* ── Связь с сервером ── */}
      <p className="flex items-center justify-center gap-2 text-xs text-ink/45">
        <span className={cn("size-2 rounded-full", stream === "live" ? "bg-emerald-500" : stream === "polling" ? "bg-amber-500" : "bg-black/20")} />
        {stream === "polling" ? t("offline") : t("online")} · {t("updated", { time: fmtTime(updatedAt, tz) })}
      </p>

      {/* ── Полноэкранный вызов ── */}
      <AnimatePresence>{called && <CallOverlay view={view} onAck={() => setAckedCall(ticket.callCount)} />}</AnimatePresence>

      {/* ── Пора возвращаться ── */}
      <AnimatePresence>
        {needReturn && isWaiting && (
          <motion.div
            initial={{ y: -80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -80, opacity: 0 }}
            className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+72px)] z-40 mx-auto flex max-w-xl items-center gap-3 rounded-[22px] bg-ink p-4 text-white shadow-2xl"
          >
            <BellRing className="size-7 shrink-0" style={{ color: "var(--brand)" }} />
            <div className="flex-1">
              <p className="text-lg font-bold">{t("returnAlert")}</p>
              <p className="text-sm text-white/70">{t("returnAlertText", { count: live.ahead ?? 0 })}</p>
            </div>
            <button type="button" className="tap rounded-xl bg-white/10 px-3 py-2 text-sm font-bold" onClick={() => run({ action: "back" })}>
              {t("back")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Шторки ── */}
      <Sheet open={drawer === "away"} onClose={() => setDrawer(null)} title={t("awayTitle")} description={t("awayText")}>
        <div className="grid grid-cols-3 gap-2">
          {[2, 3, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              onClick={() => run({ action: "away", notifyAhead: n }, () => setDrawer(null))}
              className="tap flex h-20 flex-col items-center justify-center rounded-2xl bg-paper text-center text-sm font-semibold"
            >
              <span className="font-display text-2xl font-bold">{n}</span>
              {t("carsWord", { count: n })}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={drawer === "defer"} onClose={() => setDrawer(null)} title={t("deferTitle")} description={t("deferText", { max: point.skipAheadMax })}>
        <div className="flex flex-col gap-2">
          {[1, 2].filter((n) => n === 1 || behind >= 2).map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              onClick={() => run({ action: "defer", cars: n }, () => setDrawer(null))}
              className="tap h-16 rounded-2xl bg-paper text-lg font-bold"
            >
              {t("deferCars", { count: n })}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={drawer === "cancel"} onClose={() => setDrawer(null)} title={t("cancelTitle")} description={t("cancelText", { number: ticket.number })}>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => run({ action: "cancel" }, () => setDrawer(null))}
            className="tap flex h-16 items-center justify-center gap-2 rounded-2xl bg-red-600 text-lg font-bold text-white"
          >
            {busy && <Loader2 className="size-5 animate-spin" />}
            {t("cancelConfirm")}
          </button>
          <button type="button" onClick={() => setDrawer(null)} className="tap h-16 rounded-2xl bg-paper text-lg font-bold">
            {t("keep")}
          </button>
        </div>
      </Sheet>
    </div>
  );
}

// ───────────────────────── блоки ─────────────────────────

function TicketHero({ view }: { view: TicketView }) {
  const t = useTranslations("ticket");
  const tc = useTranslations();
  const { ticket, point } = view;
  const active = ticket.status === "CALLED";
  const done = ticket.status === "DONE";
  const closed = ticket.status === "CANCELLED" || ticket.status === "NO_SHOW";

  return (
    <section
      className={cn("relative overflow-hidden rounded-[32px] p-5 transition-colors duration-500", closed ? "bg-black/[0.08] text-ink/50" : "bg-ink text-white")}
      style={active ? { background: "var(--brand)", color: "var(--on-brand)" } : undefined}
    >
      {/* перфорация талона */}
      <span className="absolute -left-3 top-[58%] size-6 rounded-full bg-paper" aria-hidden />
      <span className="absolute -right-3 top-[58%] size-6 rounded-full bg-paper" aria-hidden />

      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold uppercase tracking-[0.14em] opacity-60">{t("label")}</span>
        <StatusPill status={ticket.status} label={tc(`status.${ticket.status}`)} />
      </div>

      <div className="flex items-end justify-between gap-3">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={ticket.number}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className={cn("font-display text-[104px] font-bold leading-[0.95] tracking-tight", closed && "line-through decoration-4")}
            style={!active && !closed && !done ? { color: "var(--brand)" } : undefined}
          >
            {String(ticket.number).padStart(2, "0")}
          </motion.p>
        </AnimatePresence>
        {ticket.make && <p className="mb-3 max-w-[40%] truncate text-right text-sm font-medium opacity-60">{ticket.make}</p>}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t-2 border-dashed border-current/20 pt-4">
        <PlateBadge display={ticket.plateDisplay} size="md" />
        <div className="text-right">
          <p className="text-xs opacity-60">{t("bookedTime")}</p>
          <p className="font-display text-2xl font-bold">{fmtTime(ticket.scheduledAt, point.timezone)}</p>
        </div>
      </div>
    </section>
  );
}

function StatusPill({ status, label }: { status: Status; label: string }) {
  const tone: Record<Status, string> = {
    BOOKED: "bg-white/12 text-white",
    ARRIVED: "bg-emerald-500 text-white",
    CALLED: "bg-ink text-white animate-pulse",
    IN_SERVICE: "bg-sky-500 text-white",
    DONE: "bg-emerald-500 text-white",
    CANCELLED: "bg-black/10 text-ink/60",
    NO_SHOW: "bg-red-600 text-white",
  };
  return <span className={cn("rounded-full px-3 py-1 text-sm font-bold", tone[status])}>{label}</span>;
}

function Panel({ children, className, style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={cn("rounded-[26px] bg-white p-5", className)} style={style}>
      {children}
    </section>
  );
}

function WaitingPanel({ view }: { view: TicketView }) {
  const t = useTranslations("ticket");
  const { live, point } = view;
  const tz = point.timezone;
  const ahead = live.ahead ?? 0;

  return (
    <Panel className={cn("flex flex-col gap-4", live.soon && "ring-4")} style={live.soon ? { ["--tw-ring-color" as string]: "var(--brand)" } : undefined}>
      {live.soon && (
        <div className="-mx-5 -mt-5 rounded-t-[26px] px-5 py-3" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
          <p className="flex items-center gap-2 text-lg font-bold">
            <BellRing className="size-5" /> {t("soonTitle")}
          </p>
          <p className="text-sm opacity-80">{t("soonText")}</p>
        </div>
      )}

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={ahead}
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -24, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="font-display text-[34px] font-bold leading-[1.05]"
        >
          {t("ahead", { count: ahead })}
        </motion.p>
      </AnimatePresence>

      {live.unavailable ? (
        <p className="rounded-2xl bg-amber-100 p-3 text-amber-950">{t("noPosts")}</p>
      ) : (
        live.startFrom &&
        live.startTo && (
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-sm text-ink/55">{t("expected")}</p>
              <p className="whitespace-nowrap font-display text-[26px] font-bold leading-tight">
                {t("expectedRange", { from: fmtTime(live.startFrom, tz), to: fmtTime(live.startTo, tz) })}
              </p>
            </div>
            <p className="pb-1 text-right text-sm font-semibold text-ink/60">
              {waitLabel(t, live.waitFromMinutes ?? 0, live.waitToMinutes ?? 0)}
            </p>
          </div>
        )
      )}

      <QueueLane
        ahead={ahead}
        activePosts={live.activePosts}
        totalPosts={live.totalPosts}
        busyPosts={Math.min(live.inService, live.activePosts)}
        youLabel={t("you")}
        postsLabel={t("posts")}
      />

      {(live.delayMinutes ?? 0) >= 10 && (
        <p className="flex items-center gap-2 text-sm font-medium text-orange-700">
          <Clock className="size-4" /> {t("delay", { minutes: Math.round((live.delayMinutes ?? 0) / 5) * 5 })}
        </p>
      )}
    </Panel>
  );
}

/** «через 20–30 мин», а для долгого ожидания — «через ≈ 2 ч 45 мин». */
function waitLabel(t: ReturnType<typeof useTranslations>, from: number, to: number) {
  if (to <= 5) return t("waitSoon");
  if (to <= 90) return t("waitRange", { from, to });
  const mid = Math.round((from + to) / 2 / 5) * 5;
  return t("waitLong", { h: Math.floor(mid / 60), m: mid % 60 });
}

function CalledPanel({ view, onShow }: { view: TicketView; onShow: () => void }) {
  const t = useTranslations("ticket");
  return (
    <button type="button" onClick={onShow} className="tap w-full rounded-[26px] p-5 text-left" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
      <p className="flex items-center gap-2 text-xl font-bold">
        <BellRing className="size-6 animate-bounce" /> {t("calledTitle")}
      </p>
      <p className="font-display text-5xl font-bold">{t("calledPost", { post: view.ticket.postNumber ?? "" })}</p>
    </button>
  );
}

function InServicePanel({ view }: { view: TicketView }) {
  const t = useTranslations("ticket");
  const now = useNow(15_000);
  const { ticket, live, point } = view;
  const started = ticket.startedAt ? new Date(ticket.startedAt).getTime() : now;
  const elapsed = Math.max(0, Math.round((now - started) / 60000));
  const progress = Math.min(0.95, elapsed / Math.max(1, ticket.plannedMinutes));

  return (
    <Panel className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div className="relative grid size-20 shrink-0 place-items-center">
          <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90">
            <circle cx="40" cy="40" r="34" fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="8" />
            <motion.circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="var(--brand)"
              strokeWidth="8"
              strokeLinecap="round"
              initial={false}
              animate={{ pathLength: progress }}
              transition={{ duration: 0.8 }}
            />
          </svg>
          <Wrench className="size-8" />
        </div>
        <div>
          <p className="text-2xl font-bold leading-tight">{t("inServiceTitle")}</p>
          <p className="text-[17px] text-ink/65">{t("inServicePost", { post: ticket.postNumber ?? "" })}</p>
        </div>
      </div>
      <div className="flex justify-between rounded-2xl bg-paper px-4 py-3 text-[15px]">
        <span>{t("elapsed", { minutes: elapsed })}</span>
        {live.finishAt && <span className="font-bold">{t("readyAt", { time: fmtTime(live.finishAt, point.timezone) })}</span>}
      </div>
    </Panel>
  );
}

function DonePanel({ view, onRate }: { view: TicketView; onRate: (rating: number, feedback: string | null) => Promise<void> }) {
  const t = useTranslations("ticket");
  const { ticket } = view;
  const [rating, setRating] = useState(ticket.rating ?? 0);
  const [feedback, setFeedback] = useState("");
  const [sent, setSent] = useState(!!ticket.rating);

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col items-center gap-1 text-center">
        <motion.div initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }}>
          <CheckCircle2 className="size-16 text-emerald-500" strokeWidth={2.4} />
        </motion.div>
        <p className="font-display text-3xl font-bold">{t("doneTitle")}</p>
        <p className="text-ink/65">{t("doneText")}</p>
        <div className="mt-4 w-full rounded-2xl bg-paper p-4">
          <p className="text-sm text-ink/55">{t("toPay")}</p>
          <p className="font-display text-4xl font-bold">{formatTenge(ticket.totalAmount ?? ticket.estimatedTotal)}</p>
        </div>
      </Panel>

      <Panel className="flex flex-col items-center gap-3 text-center">
        <p className="text-lg font-bold">{sent ? t("rateThanks") : t("rateTitle")}</p>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={sent}
              onClick={() => setRating(n)}
              aria-label={`${n}`}
              className="tap grid size-12 place-items-center"
            >
              <Star className={cn("size-10", n <= rating ? "fill-amber-400 text-amber-400" : "text-black/15")} />
            </button>
          ))}
        </div>
        {!sent && rating > 0 && (
          <>
            {rating < 5 && (
              <textarea
                className="min-h-20 w-full resize-none rounded-xl border-2 border-black/10 bg-paper p-3 text-base outline-none focus:border-ink"
                placeholder={t("rateComment")}
                maxLength={500}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            )}
            <button
              type="button"
              className="tap h-14 w-full rounded-2xl bg-ink text-lg font-bold text-white"
              onClick={async () => {
                await onRate(rating, feedback || null);
                setSent(true);
              }}
            >
              {t("rateSend")}
            </button>
          </>
        )}
      </Panel>
    </div>
  );
}

function CallOverlay({ view, onAck }: { view: TicketView; onAck: () => void }) {
  const t = useTranslations("ticket");
  const { ticket, point } = view;
  const now = useNow(1000);
  const deadline = ticket.calledAt ? new Date(ticket.calledAt).getTime() + point.noShowMinutes * 60000 : null;
  const left = deadline ? Math.max(0, Math.ceil((deadline - now) / 60000)) : point.noShowMinutes;

  // Звонок + вибрация каждые 5 секунд, пока клиент не нажал «Иду!» (не дольше 2 минут).
  useEffect(() => {
    const ring = () => {
      playCallChime();
      vibrate(CALL_VIBRATION);
    };
    ring();
    const id = setInterval(ring, 5000);
    const stop = setTimeout(() => clearInterval(id), 120_000);
    const title = document.title;
    let flip = false;
    const blink = setInterval(() => {
      flip = !flip;
      document.title = flip ? `🔔 ${t("calledText", { post: ticket.postNumber ?? "" })}` : title;
    }, 1000);
    return () => {
      clearInterval(id);
      clearTimeout(stop);
      clearInterval(blink);
      document.title = title;
    };
  }, [t, ticket.postNumber]);

  return (
    <motion.div
      role="alertdialog"
      aria-live="assertive"
      aria-label={t("calledTitle")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+48px)] text-center"
      style={{ background: "var(--brand)", color: "var(--on-brand)" }}
    >
      {/* расходящиеся волны */}
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="pointer-events-none absolute left-1/2 top-[42%] size-64 -translate-x-1/2 -translate-y-1/2 rounded-full border-[6px] border-current"
          initial={{ scale: 0.4, opacity: 0.5 }}
          animate={{ scale: 2.6, opacity: 0 }}
          transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8, ease: "easeOut" }}
        />
      ))}

      <p className="relative flex items-center gap-2 text-2xl font-bold uppercase tracking-wide">
        <BellRing className="size-7 animate-bounce" /> {t("calledTitle")}
      </p>

      <div className="relative flex flex-col items-center">
        <motion.p
          initial={{ scale: 0.6 }}
          animate={{ scale: [1, 1.06, 1] }}
          transition={{ duration: 1.2, repeat: Infinity }}
          className="font-display text-[clamp(88px,30vw,180px)] font-bold leading-none"
        >
          {ticket.postNumber ?? "—"}
        </motion.p>
        <p className="font-display text-3xl font-bold uppercase">{t("postWord")}</p>
        <div className="mt-6">
          <PlateBadge display={ticket.plateDisplay} size="lg" />
        </div>
        <p className="mt-6 max-w-xs text-lg font-semibold opacity-80">{t("calledExpires", { minutes: left })}</p>
      </div>

      <button
        type="button"
        onClick={onAck}
        className="tap relative h-20 w-full max-w-md rounded-[26px] bg-ink font-display text-2xl font-bold text-white shadow-2xl"
      >
        {t("calledAck")}
      </button>
    </motion.div>
  );
}

function ActionButton({
  children,
  icon,
  onClick,
  disabled,
  primary,
  danger,
  className,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "tap flex min-h-16 items-center justify-center gap-2 rounded-[20px] px-3 text-[15px] font-bold leading-tight disabled:opacity-40",
        primary ? "h-[72px] font-display text-xl" : danger ? "bg-white text-red-600" : "bg-white text-ink",
        className,
      )}
      style={primary ? { background: "var(--brand)", color: "var(--on-brand)" } : undefined}
    >
      {icon}
      {children}
    </button>
  );
}

function Contact({ href, icon, label, external }: { href: string; icon: React.ReactNode; label: string; external?: boolean }) {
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

function Sheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Drawer open={open} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="client-theme bg-white text-ink">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-6">
          <div className="mx-auto h-1.5 w-12 rounded-full bg-black/10" aria-hidden />
          <div>
            <DrawerTitle className="text-2xl font-bold text-ink">{title}</DrawerTitle>
            {description && <DrawerDescription className="mt-1 text-[15px] text-ink/60">{description}</DrawerDescription>}
          </div>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
