import type { PostState } from "../types";
import { addMinutes, atLocalMinutes, formatHm, parseHm } from "../time/zoned";

/**
 * Свободное время для записи.
 *
 * Записи не привязаны к конкретному посту заранее, поэтому проверяем ёмкость:
 * в любой момент интервала [start, start + длительность) число занятых
 * интервалов должно быть меньше числа работающих постов. Для интервалов
 * это условие достаточно, чтобы потом разложить машины по постам.
 *
 * Владелец может отдать под онлайн-запись только часть постов
 * (acceptsOnline) — остальные остаются для записи через администратора.
 */

export interface WorkingHours {
  open: string; // "09:00"
  close: string; // "21:00"
}

/** Расписание по дням недели: 0 = вс … 6 = сб; null — выходной. */
export type WeekSchedule = Record<number, WorkingHours | null>;

export interface BusyInterval {
  start: Date;
  end: Date;
  /** Запись пришла онлайн (учитывается в онлайн-квоте). */
  online: boolean;
}

export interface SlotQuery {
  dateKey: string;
  tz: string;
  hours: WorkingHours | null;
  stepMinutes: number;
  durationMinutes: number;
  posts: readonly PostState[];
  busy: readonly BusyInterval[];
  now: Date;
  /** Минимальный запас до начала записи (клиент должен успеть доехать). */
  minLeadMinutes: number;
  /** Онлайн-клиент видит только онлайн-квоту; администратор — все посты. */
  channel: "ONLINE" | "STAFF";
}

export interface Slot {
  start: Date;
  hm: string;
  available: boolean;
  /** Сколько машин ещё можно поставить на это время. */
  free: number;
}

function capacityAt(posts: readonly PostState[], t: Date, onlineOnly: boolean): number {
  let n = 0;
  for (const p of posts) {
    if (p.status === "OFF") continue;
    if (onlineOnly && !p.acceptsOnline) continue;
    if (p.status === "PAUSED" && (!p.pausedUntil || p.pausedUntil > t)) continue;
    n++;
  }
  return n;
}

function busyAt(busy: readonly BusyInterval[], t: Date, onlineOnly: boolean): number {
  let n = 0;
  for (const b of busy) {
    if (onlineOnly && !b.online) continue;
    if (b.start <= t && t < b.end) n++;
  }
  return n;
}

/** Минимальный запас ёмкости на интервале [start, end). */
function minFree(q: SlotQuery, start: Date, end: Date, onlineOnly: boolean): number {
  // Ёмкость и занятость меняются только в «точках событий».
  const points = new Set<number>([start.getTime()]);
  for (const b of q.busy) {
    if (b.start > start && b.start < end) points.add(b.start.getTime());
  }
  for (const p of q.posts) {
    if (p.pausedUntil && p.pausedUntil > start && p.pausedUntil < end) points.add(p.pausedUntil.getTime());
  }
  let free = Infinity;
  for (const ts of points) {
    const t = new Date(ts);
    free = Math.min(free, capacityAt(q.posts, t, onlineOnly) - busyAt(q.busy, t, onlineOnly));
  }
  return free;
}

export function listSlots(q: SlotQuery): Slot[] {
  if (!q.hours) return [];
  const open = parseHm(q.hours.open);
  const close = parseHm(q.hours.close);
  const earliest = addMinutes(q.now, q.minLeadMinutes);
  const slots: Slot[] = [];

  for (let m = open; m + q.durationMinutes <= close; m += q.stepMinutes) {
    const start = atLocalMinutes(q.dateKey, m, q.tz);
    const end = addMinutes(start, q.durationMinutes);
    let free = minFree(q, start, end, false);
    if (q.channel === "ONLINE") free = Math.min(free, minFree(q, start, end, true));
    free = Math.max(0, free);
    slots.push({ start, hm: formatHm(m), available: free > 0 && start >= earliest, free });
  }
  return slots;
}

/** Ближайшее свободное время (для администратора: «поставить на ближайшее»). */
export function firstAvailable(q: SlotQuery): Slot | null {
  return listSlots(q).find((s) => s.available) ?? null;
}
