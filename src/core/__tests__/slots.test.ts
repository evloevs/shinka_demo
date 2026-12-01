import { describe, expect, it } from "vitest";
import { firstAvailable, listSlots, type BusyInterval, type SlotQuery } from "../schedule/slots";
import { DAY, post, T, TZ } from "./helpers";

const busy = (from: string, to: string, online = true): BusyInterval => ({ start: T(from), end: T(to), online });

const base = (p: Partial<SlotQuery> = {}): SlotQuery => ({
  dateKey: DAY,
  tz: TZ,
  hours: { open: "09:00", close: "13:00" },
  stepMinutes: 30,
  durationMinutes: 40,
  posts: [post("p1", 1), post("p2", 2)],
  busy: [],
  now: T("08:00"),
  minLeadMinutes: 30,
  channel: "ONLINE",
  ...p,
});

const free = (q: SlotQuery) => listSlots(q).filter((s) => s.available).map((s) => s.hm);

describe("слоты записи", () => {
  it("пустой день: каждые 30 минут, работа успевает до закрытия", () => {
    expect(free(base())).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00"]);
  });

  it("выходной — нет слотов", () => {
    expect(listSlots(base({ hours: null }))).toEqual([]);
  });

  it("оба поста заняты 10:00–10:40 — пересекающиеся слоты недоступны", () => {
    const q = base({ busy: [busy("10:00", "10:40"), busy("10:00", "10:40")] });
    expect(free(q)).toEqual(["09:00", "11:00", "11:30", "12:00"]);
    expect(listSlots(q).find((s) => s.hm === "10:30")!.free).toBe(0);
  });

  it("один пост занят — остаётся 1 место", () => {
    const q = base({ busy: [busy("10:00", "10:40")] });
    expect(listSlots(q).find((s) => s.hm === "10:00")!.free).toBe(1);
  });

  it("нельзя записаться в прошлое и ближе запаса", () => {
    expect(free(base({ now: T("10:10") }))).toEqual(["11:00", "11:30", "12:00"]);
  });

  it("онлайн-квота: 1 из 2 постов под онлайн", () => {
    const posts = [post("p1", 1), post("p2", 2, { acceptsOnline: false })];
    const q = base({ posts, busy: [busy("10:00", "10:40", true)] });
    expect(free(q)).not.toContain("10:00");
    expect(free({ ...q, channel: "STAFF" })).toContain("10:00"); // администратор может
  });

  it("записи администратора не съедают онлайн-квоту, но занимают посты", () => {
    const posts = [post("p1", 1), post("p2", 2, { acceptsOnline: false })];
    const q = base({ posts, busy: [busy("10:00", "10:40", false)] });
    expect(free(q)).toContain("10:00");
    const full = base({ posts, busy: [busy("10:00", "10:40", false), busy("10:00", "10:40", false)] });
    expect(free(full)).not.toContain("10:00");
  });

  it("пауза поста до 11:00 уменьшает ёмкость", () => {
    const posts = [post("p1", 1), post("p2", 2, { status: "PAUSED", pausedUntil: T("11:00") })];
    const q = base({ posts, busy: [busy("09:00", "11:00")] });
    expect(free(q)).toEqual(["11:00", "11:30", "12:00"]);
  });

  it("ближайшее свободное время для администратора", () => {
    const q = base({ channel: "STAFF", now: T("08:30"), busy: [busy("09:00", "09:40"), busy("09:00", "10:00")] });
    expect(firstAvailable(q)?.hm).toBe("10:00");
  });
});
