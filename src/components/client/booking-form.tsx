"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronRight, Loader2, Minus, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { formatPhoneInput, parseKzPhone } from "@/core/phone/kz-phone";
import { formatTenge, quote, type PriceRuleDef } from "@/core/pricing/price";
import { RADII, VEHICLE_TYPES, type VehicleType } from "@/core/types";
import { formatPlateInput, parsePlate } from "@/core/vehicle/plate";
import { useRouter } from "@/i18n/navigation";
import { fmtDayShort, fmtTime, nextDays, pick, type Locale } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CatalogService, PublicPoint } from "@/server/points/public";
import { VehicleIcon } from "./vehicle-icon";

interface SlotDto {
  start: string;
  hm: string;
  available: boolean;
  free: number;
}

type RadiusChoice = number | "unknown" | null;

const MEMORY_KEY = "shinka:lastCar";
const EXCLUSIVE = ["seasonal_own", "seasonal_rims"]; // либо переобувка, либо замена колёс

export function BookingForm({
  point,
  services,
  rules,
  makes,
}: {
  point: PublicPoint;
  services: CatalogService[];
  rules: PriceRuleDef[];
  makes: string[];
}) {
  const t = useTranslations("book");
  const tc = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();

  // ── Машина
  const [plate, setPlate] = useState("");
  const [plateOther, setPlateOther] = useState(false);
  const [plateTouched, setPlateTouched] = useState(false);
  const [make, setMake] = useState<string | null>(null);
  const [makeOther, setMakeOther] = useState(false);
  const [vehicleType, setVehicleType] = useState<VehicleType>("CAR");
  const [radius, setRadius] = useState<RadiusChoice>(null);
  // ── Услуги
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  // ── Время
  const days = useMemo(() => nextDays(point.timezone, Math.min(point.bookingDaysAhead, 10)), [point.timezone, point.bookingDaysAhead]);
  const [date, setDate] = useState(days[0]);
  const [slots, setSlots] = useState<SlotDto[] | null>(null);
  const [closedDay, setClosedDay] = useState(false);
  const [slot, setSlot] = useState<string | null>(null);
  // ── Контакт
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const plateRef = useRef<HTMLElement>(null);
  const serviceRef = useRef<HTMLElement>(null);
  const slotRef = useRef<HTMLElement>(null);

  // Запоминаем машину — повторная запись в один тап.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "null");
      if (saved) {
        /* eslint-disable react-hooks/set-state-in-effect -- восстановление сохранённого черновика один раз при монтировании */
        setPlate(saved.plate ?? "");
        setPlateOther(!!saved.plateOther);
        setMake(saved.make ?? null);
        setVehicleType(saved.vehicleType ?? "CAR");
        setRadius(saved.radius ?? null);
        setPhone(saved.phone ?? "");
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {}
  }, []);

  const plateResult = parsePlate(plate, plateOther);
  const phoneResult = phone.replace(/\D/g, "").length > 1 ? parseKzPhone(phone) : null;

  const lines = Object.entries(selected).map(([serviceId, qty]) => ({ serviceId, qty }));
  const radiusValue = typeof radius === "number" ? radius : null;
  const q = lines.length ? quote(services, rules, lines, vehicleType, radiusValue) : null;
  const minutes = q?.minutes ?? 40;

  // Свободное время: перезапрашиваем при смене дня и длительности работ.
  useEffect(() => {
    const ctrl = new AbortController();
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- сброс перед загрузкой */
    setSlots(null);
    fetch(`/api/v1/points/${point.slug}/slots?date=${date}&minutes=${minutes}`, { signal: ctrl.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((data: { slots: SlotDto[]; closed: boolean }) => {
        setSlots(data.slots ?? []);
        setClosedDay(!!data.closed);
        setSlot((current) => (current && data.slots?.some((s) => s.start === current && s.available) ? current : null));
      })
      .catch((e) => {
        if (e.name !== "AbortError") setSlots([]);
      });
    return () => ctrl.abort();
  }, [point.slug, date, minutes]);

  const toggleService = (s: CatalogService) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[s.id]) {
        delete next[s.id];
      } else {
        if (EXCLUSIVE.includes(s.code)) {
          for (const other of services) if (EXCLUSIVE.includes(other.code)) delete next[other.id];
        }
        next[s.id] = s.defaultQty ?? 1;
      }
      return next;
    });
  };

  const missing: ("plate" | "service" | "slot")[] = [];
  if (!plateResult.ok) missing.push("plate");
  if (!lines.length) missing.push("service");
  if (!slot) missing.push("slot");
  const phoneInvalid = !!phoneResult && !phoneResult.ok;

  const submit = async () => {
    if (missing.length) {
      setPlateTouched(true);
      ({ plate: plateRef, service: serviceRef, slot: slotRef })[missing[0]].current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast(t(`missing.${missing[0]}`));
      return;
    }
    if (phoneInvalid) {
      setPhoneTouched(true);
      toast.error(t("errors.BAD_PHONE"));
      return;
    }
    setSubmitting(true);
    try {
      localStorage.setItem(MEMORY_KEY, JSON.stringify({ plate, plateOther, make, vehicleType, radius, phone }));
    } catch {}
    try {
      const res = await fetch(`/api/v1/points/${point.slug}/tickets`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          plate,
          plateOther,
          make,
          vehicleType,
          radius: radiusValue,
          services: lines,
          start: slot,
          phone: phoneResult?.ok ? phoneResult.e164 : null,
          note: note || null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        rememberTicket(point.slug, data.token);
        router.push(`/q/${point.slug}/t/${data.token}`);
        return;
      }
      const code: string = data.error?.code ?? "DEFAULT";
      const d = data.error?.details ?? {};
      if (code === "DUPLICATE" && d.token) {
        toast(t("duplicateOpen"));
        router.push(`/q/${point.slug}/t/${d.token}`);
        return;
      }
      if (code === "SLOT_TAKEN") {
        setSlot(null);
        refetchSlots();
      }
      const known = ["SLOT_TAKEN", "DUPLICATE", "DEVICE_LIMIT", "POINT_CLOSED", "BAD_PLATE", "BAD_PHONE"];
      toast.error(
        t(`errors.${known.includes(code) ? code : "DEFAULT"}`, {
          number: d.number ?? "",
          time: d.scheduledAt ? fmtTime(d.scheduledAt, point.timezone) : "",
          limit: d.limit ?? "",
        }),
      );
    } catch {
      toast.error(t("errors.NETWORK"));
    } finally {
      setSubmitting(false);
    }
  };

  const refetchSlots = () => {
    fetch(`/api/v1/points/${point.slug}/slots?date=${date}&minutes=${minutes}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => setSlots(data.slots ?? []))
      .catch(() => {});
  };

  const availableSlots = slots?.filter((s) => s.available) ?? [];

  return (
    <div className="flex flex-col gap-4 pb-32 pt-5">
      <h1 className="font-display text-[28px] font-bold leading-tight">{t("title")}</h1>

      {/* ── Машина ── */}
      <Section ref={plateRef} title={t("car")} done={plateResult.ok}>
        <PlateInput
          value={plate}
          other={plateOther}
          onChange={setPlate}
          onBlur={() => setPlateTouched(true)}
          valid={plateResult.ok}
          placeholder={tc("plate.placeholder")}
        />
        {plateTouched && !plateResult.ok && plateResult.error && (
          <p className="text-sm font-medium text-red-600">{tc(`plate.errors.${plateResult.error}`)}</p>
        )}
        <button
          type="button"
          onClick={() => {
            setPlateOther((v) => !v);
            setPlate("");
          }}
          className="self-start text-sm font-semibold text-ink/60 underline underline-offset-4"
        >
          {plateOther ? t("kzPlate") : t("otherPlate")}
        </button>

        <Label hint={t("optional")}>{t("make")}</Label>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
          {makes.map((m) => (
            <Chip key={m} active={make === m && !makeOther} onClick={() => { setMakeOther(false); setMake(make === m ? null : m); }}>
              {m}
            </Chip>
          ))}
          <Chip active={makeOther} onClick={() => { setMakeOther(!makeOther); setMake(null); }}>
            {t("otherMake")}
          </Chip>
        </div>
        {makeOther && (
          <input
            autoFocus
            className="h-14 rounded-2xl border-2 border-black/10 bg-paper px-4 text-lg outline-none focus:border-ink"
            placeholder={t("makePlaceholder")}
            maxLength={40}
            value={make ?? ""}
            onChange={(e) => setMake(e.target.value)}
          />
        )}

        <Label>{t("type")}</Label>
        <div className="grid grid-cols-3 gap-2">
          {VEHICLE_TYPES.map((vt) => (
            <button
              key={vt}
              type="button"
              onClick={() => setVehicleType(vt)}
              aria-pressed={vehicleType === vt}
              className={cn(
                "tap flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 text-center text-[13px] font-semibold leading-tight",
                vehicleType === vt ? "border-ink bg-ink text-white" : "border-transparent bg-paper text-ink/80",
              )}
            >
              <VehicleIcon type={vt} className="h-7 w-12" />
              {tc(`vehicleType.${vt}`)}
            </button>
          ))}
        </div>

        <Label hint={t("radiusHint")}>{t("radius")}</Label>
        <div className="grid grid-cols-5 gap-1.5">
          {RADII.map((r) => (
            <Chip key={r} active={radius === r} onClick={() => setRadius(r)} block>
              R{r}
              {r === 22 ? "+" : ""}
            </Chip>
          ))}
        </div>
        <Chip active={radius === "unknown"} onClick={() => setRadius("unknown")} block>
          {t("radiusUnknown")}
        </Chip>
      </Section>

      {/* ── Услуга ── */}
      <Section ref={serviceRef} title={t("service")} done={lines.length > 0}>
        <div className="flex flex-col gap-2">
          {services.map((s) => {
            const active = !!selected[s.id];
            const single = quote(services, rules, [{ serviceId: s.id, qty: 1 }], vehicleType, radiusValue).lines[0];
            const price =
              single.unitPrice === 0
                ? t("free")
                : radiusValue
                  ? `${formatTenge(single.unitPrice)}${s.unit === "WHEEL" ? ` ${t("perWheel")}` : ""}`
                  : t("from", { price: formatTenge(single.unitPrice) });
            return (
              <div key={s.id} className={cn("rounded-2xl border-2 transition-colors", active ? "border-ink bg-white" : "border-transparent bg-paper")}>
                <button type="button" onClick={() => toggleService(s)} aria-pressed={active} className="tap flex w-full items-center gap-3 p-4 text-left">
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
                      active ? "border-ink bg-ink text-white" : "border-black/20",
                    )}
                  >
                    {active && <Check className="size-4" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold leading-snug">{pick(locale, s.nameRu, s.nameKk)}</span>
                    {s.descRu && <span className="block text-sm text-ink/55">{pick(locale, s.descRu, s.descKk)}</span>}
                    <span className="mt-1 block text-[15px] font-bold">{price}</span>
                  </span>
                </button>
                <AnimatePresence initial={false}>
                  {active && s.unit === "WHEEL" && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="flex items-center justify-between px-4 pb-4 pl-14">
                        <span className="text-sm text-ink/60">{t("qty")}</span>
                        <Stepper
                          value={selected[s.id]}
                          onChange={(v) => setSelected((p) => ({ ...p, [s.id]: v }))}
                          min={1}
                          max={s.code === "balancing" ? 8 : 4}
                        />
                      </div>
                    </motion.div>
                  )}
                  {active && s.code === "other" && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 pb-4">
                        <textarea
                          className="min-h-24 w-full resize-none rounded-xl border-2 border-black/10 bg-paper p-3 text-base outline-none focus:border-ink"
                          placeholder={t("notePlaceholder")}
                          aria-label={t("note")}
                          maxLength={300}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
        {q?.approximate && lines.length > 0 && <p className="text-sm text-ink/55">{t("approx")}</p>}
      </Section>

      {/* ── Время ── */}
      <Section ref={slotRef} title={t("when")} done={!!slot}>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
          {days.map((d, i) => {
            const label = i === 0 ? t("today") : i === 1 ? t("tomorrow") : fmtDayShort(d, locale, point.timezone).weekday;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDate(d)}
                aria-pressed={date === d}
                className={cn(
                  "tap flex min-w-[76px] flex-col items-center rounded-2xl px-3 py-2.5",
                  date === d ? "bg-ink text-white" : "bg-paper text-ink",
                )}
              >
                <span className="text-sm font-bold capitalize">{label}</span>
                <span className={cn("text-xs", date === d ? "text-white/60" : "text-ink/50")}>
                  {fmtDayShort(d, locale, point.timezone).day}
                </span>
              </button>
            );
          })}
        </div>

        {slots === null ? (
          <div className="flex h-28 items-center justify-center gap-2 text-ink/50">
            <Loader2 className="size-5 animate-spin" /> {t("loadingSlots")}
          </div>
        ) : availableSlots.length === 0 ? (
          <div className="rounded-2xl bg-paper p-5 text-center">
            <p className="font-bold">{closedDay ? t("closedDay") : t("noSlots")}</p>
            <p className="text-sm text-ink/55">{t("noSlotsHint")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {availableSlots.map((s) => (
              <button
                key={s.start}
                type="button"
                onClick={() => setSlot(s.start)}
                aria-pressed={slot === s.start}
                className={cn(
                  "tap flex h-14 flex-col items-center justify-center rounded-2xl font-display text-lg font-bold",
                  slot === s.start ? "bg-ink text-white" : "bg-paper text-ink",
                )}
              >
                {s.hm}
                {s.free === 1 && <span className={cn("font-sans text-[10px] font-semibold", slot === s.start ? "text-white/60" : "text-orange-600")}>{t("places", { count: 1 })}</span>}
              </button>
            ))}
          </div>
        )}
      </Section>

      {/* ── Телефон ── */}
      <Section title={t("contact")} hint={t("optional")}>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          className={cn(
            "h-14 rounded-2xl border-2 bg-paper px-4 font-display text-xl tracking-wide outline-none focus:border-ink",
            phoneTouched && phoneInvalid ? "border-red-500" : "border-black/10",
          )}
          placeholder={tc("phone.placeholder")}
          value={phone}
          onChange={(e) => setPhone(e.target.value ? formatPhoneInput(e.target.value) : "")}
          onFocus={() => !phone && setPhone("+7 ")}
          onBlur={() => {
            setPhoneTouched(true);
            if (phone.replace(/\D/g, "").length <= 1) setPhone("");
          }}
        />
        {phoneTouched && phoneInvalid && phoneResult?.error && (
          <p className="text-sm font-medium text-red-600">{tc(`phone.errors.${phoneResult.error}`)}</p>
        )}
        <p className="text-sm text-ink/55">{t("contactHint")}</p>
      </Section>

      {/* ── Итог ── */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.06] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-xl items-center gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3">
          <div className="min-w-0 flex-1">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p
                key={q?.total ?? 0}
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -8, opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="font-display text-xl font-bold leading-tight"
              >
                {q ? (q.total ? formatTenge(q.total) : t("free")) : "—"}
              </motion.p>
            </AnimatePresence>
            <p className="truncate text-sm text-ink/55">
              {q ? t("summaryMinutes", { minutes: q.minutes }) : ""}
              {slot ? ` · ${fmtTime(slot, point.timezone)}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className={cn(
              "tap flex h-16 min-w-[56%] items-center justify-center gap-2 rounded-[20px] px-5 font-display text-lg font-bold transition-opacity",
              missing.length ? "bg-ink/10 text-ink/50" : "",
            )}
            style={missing.length ? undefined : { background: "var(--brand)", color: "var(--on-brand)" }}
          >
            {submitting ? (
              <>
                <Loader2 className="size-5 animate-spin" /> {t("submitting")}
              </>
            ) : missing.length ? (
              <span className="text-base">{t(`missing.${missing[0]}`)}</span>
            ) : (
              <>
                {t("submit")} <ChevronRight className="size-5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function rememberTicket(slug: string, token: string) {
  try {
    const key = `shinka:tickets:${slug}`;
    const list: string[] = JSON.parse(localStorage.getItem(key) ?? "[]");
    localStorage.setItem(key, JSON.stringify([token, ...list.filter((x) => x !== token)].slice(0, 5)));
  } catch {}
}

// ───────────────────────── мелкие компоненты ─────────────────────────

function Section({
  title,
  hint,
  done,
  children,
  ref,
}: {
  title: string;
  hint?: string;
  done?: boolean;
  children: React.ReactNode;
  ref?: React.Ref<HTMLElement>;
}) {
  return (
    <section ref={ref} className="flex scroll-mt-24 flex-col gap-3 rounded-[26px] bg-white p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <span
          className={cn(
            "grid size-6 place-items-center rounded-full transition-colors",
            done ? "bg-emerald-500 text-white" : "bg-black/[0.07] text-transparent",
          )}
        >
          <Check className="size-3.5" strokeWidth={3.5} />
        </span>
        {title}
        {hint && <span className="text-sm font-normal text-ink/45">· {hint}</span>}
      </h2>
      {children}
    </section>
  );
}

function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <p className="mt-2 text-sm font-semibold text-ink/70">
      {children}
      {hint && <span className="font-normal text-ink/45"> · {hint}</span>}
    </p>
  );
}

function Chip({ active, onClick, children, block }: { active: boolean; onClick: () => void; children: React.ReactNode; block?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "tap h-12 shrink-0 rounded-2xl px-4 text-[15px] font-bold",
        block && "w-full px-0",
        active ? "bg-ink text-white" : "bg-paper text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Stepper({ value, onChange, min, max }: { value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <div className="flex items-center gap-1 rounded-2xl bg-paper p-1">
      <button type="button" className="tap grid size-11 place-items-center rounded-xl bg-white disabled:opacity-30" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="−">
        <Minus className="size-5" />
      </button>
      <span className="w-8 text-center font-display text-lg font-bold">{value}</span>
      <button type="button" className="tap grid size-11 place-items-center rounded-xl bg-white disabled:opacity-30" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="+">
        <Plus className="size-5" />
      </button>
    </div>
  );
}

function PlateInput({
  value,
  other,
  onChange,
  onBlur,
  valid,
  placeholder,
}: {
  value: string;
  other: boolean;
  onChange: (v: string) => void;
  onBlur: () => void;
  valid: boolean;
  placeholder: string;
}) {
  return (
    <label
      className={cn(
        "flex h-[72px] items-center gap-3 rounded-2xl border-[3px] bg-white pl-2 pr-4 transition-colors focus-within:shadow-[0_0_0_4px_rgba(0,0,0,0.08)]",
        valid ? "border-emerald-600" : "border-ink",
      )}
    >
      {!other && (
        <span className="flex h-12 w-9 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg bg-[#00AFCA]" aria-hidden>
          <span className="size-4 rounded-full bg-[#FEC50C]" />
          <span className="text-[10px] font-bold text-white">KZ</span>
        </span>
      )}
      <input
        className="w-full min-w-0 bg-transparent font-display text-[26px] font-semibold uppercase tracking-[0.04em] outline-none placeholder:text-ink/20"
        value={value}
        placeholder={other ? "A123BC 777" : placeholder}
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        maxLength={other ? 14 : 10}
        onChange={(e) => onChange(other ? e.target.value.toUpperCase() : formatPlateInput(e.target.value))}
        onBlur={onBlur}
      />
      {valid && <Check className="size-7 shrink-0 text-emerald-600" strokeWidth={3} />}
    </label>
  );
}
