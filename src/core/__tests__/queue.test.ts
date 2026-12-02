import { describe, expect, it } from "vitest";
import { findExpired, pickNext } from "../queue/dispatch";
import { estimateQueue, smoothMinutes, uncertainty } from "../queue/estimate";
import { deferSortAt, positionOf, requeueSortAt, waitingQueue } from "../queue/order";
import { speedFactor } from "../queue/speed";
import { applyAction, canApply } from "../status/transitions";
import { post, T, ticket } from "./helpers";

const NOW = T("10:00");
const hm = (d: Date) => d.toISOString().slice(11, 16); // UTC, удобно сравнивать: 10:00 Алматы = 05:00Z
const local = (d: Date) => {
  const m = (d.getTime() - T("00:00").getTime()) / 60000;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
};
void hm;

describe("порядок очереди и позиция", () => {
  it("по времени записи, при равенстве — по номеру", () => {
    const a = ticket({ at: "10:30", number: 5 });
    const b = ticket({ at: "10:00", number: 9 });
    const c = ticket({ at: "10:30", number: 2 });
    expect(waitingQueue([a, b, c]).map((t) => t.number)).toEqual([9, 2, 5]);
    expect(positionOf([a, b, c], a.id)).toEqual({ position: 3, ahead: 2 });
  });

  it("вызванные и обслуживаемые не стоят в очереди", () => {
    const a = ticket({ at: "09:30", status: "IN_SERVICE" });
    const b = ticket({ at: "09:45", status: "CALLED" });
    const c = ticket({ at: "10:00", status: "ARRIVED" });
    expect(positionOf([a, b, c], c.id)).toEqual({ position: 1, ahead: 0 });
    expect(positionOf([a, b, c], a.id)).toBeNull();
  });
});

describe("пропустить вперёд / вернуть в очередь", () => {
  const q = () => [
    ticket({ id: "a", at: "10:00", status: "ARRIVED" }),
    ticket({ id: "b", at: "10:00", status: "ARRIVED" }),
    ticket({ id: "c", at: "10:30" }),
    ticket({ id: "d", at: "11:00" }),
  ];

  it("пропустить 1 машину", () => {
    const tickets = q();
    const sortAt = deferSortAt(tickets, "a", 1)!;
    tickets[0].sortAt = sortAt;
    expect(waitingQueue(tickets).map((t) => t.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("пропустить 2 машины", () => {
    const tickets = q();
    tickets[0].sortAt = deferSortAt(tickets, "a", 2)!;
    expect(waitingQueue(tickets).map((t) => t.id)).toEqual(["b", "c", "a", "d"]);
  });

  it("последнему пропускать некого", () => {
    expect(deferSortAt(q(), "d", 1)).toBeNull();
  });

  it("пропуск больше длины очереди — в конец", () => {
    const tickets = q();
    tickets[1].sortAt = deferSortAt(tickets, "b", 10)!;
    expect(waitingQueue(tickets).map((t) => t.id)).toEqual(["a", "c", "d", "b"]);
  });

  it("неявка возвращается через 2 машины", () => {
    const tickets = q();
    const late = ticket({ id: "x", at: "09:30", status: "ARRIVED" });
    late.sortAt = requeueSortAt([...tickets, late], "x", 2, NOW);
    expect(waitingQueue([...tickets, late]).map((t) => t.id)).toEqual(["a", "b", "x", "c", "d"]);
  });
});

describe("кого вызвать (pickNext)", () => {
  it("первый по очереди из приехавших", () => {
    const tickets = [ticket({ id: "late", at: "10:30", status: "ARRIVED" }), ticket({ id: "early", at: "09:50", status: "ARRIVED" })];
    expect(pickNext(tickets, NOW)?.id).toBe("early");
  });

  it("записанный на 10:05 вызывается раньше приехавшего на 10:40", () => {
    const tickets = [ticket({ id: "here", at: "10:40", status: "ARRIVED" }), ticket({ id: "due", at: "10:05" })];
    expect(pickNext(tickets, NOW)?.id).toBe("due");
  });

  it("записанного на 11:00 не вызываем, приехавший заполняет простой", () => {
    const tickets = [ticket({ id: "future", at: "11:00" }), ticket({ id: "walk", at: "11:30", status: "ARRIVED" })];
    expect(pickNext(tickets, NOW)?.id).toBe("walk");
  });

  it("никого — null", () => {
    expect(pickNext([ticket({ at: "12:00" })], NOW)).toBeNull();
  });
});

describe("сгорание талонов", () => {
  it("вызван больше N минут назад или не приехал к записи", () => {
    const called = ticket({ id: "c", at: "09:30", status: "CALLED", calledAt: T("09:49") });
    const fresh = ticket({ id: "f", at: "09:40", status: "CALLED", calledAt: T("09:55") });
    const noArrive = ticket({ id: "n", at: "09:40" });
    const ok = ticket({ id: "o", at: "09:50" });
    const ids = findExpired([called, fresh, noArrive, ok], NOW, { noShowMinutes: 10, lateMinutes: 15 }).map((t) => t.id);
    expect(ids).toEqual(["c", "n"]);
  });
});

describe("прогноз ожидания", () => {
  it("1 пост, 3 машины по 30 мин — по очереди", () => {
    const tickets = ["a", "b", "c"].map((id, i) => ticket({ id, at: "09:00", number: i + 1, status: "ARRIVED" }));
    const e = estimateQueue([post("p1", 1)], tickets, NOW, { speed: 1 });
    expect(["a", "b", "c"].map((id) => local(e.tickets.get(id)!.startAt))).toEqual(["10:00", "10:30", "11:00"]);
    expect(e.tickets.get("c")!.ahead).toBe(2);
    expect(e.tickets.get("c")!.waitMinutes).toBe(60);
  });

  it("3 поста — первые три сразу, четвёртая через 30 минут", () => {
    const tickets = ["a", "b", "c", "d"].map((id, i) => ticket({ id, at: "09:00", number: i + 1, status: "ARRIVED" }));
    const e = estimateQueue([post("p1", 1), post("p2", 2), post("p3", 3)], tickets, NOW, { speed: 1 });
    expect(["a", "b", "c", "d"].map((id) => local(e.tickets.get(id)!.startAt))).toEqual(["10:00", "10:00", "10:00", "10:30"]);
    expect(new Set(["a", "b", "c"].map((id) => e.tickets.get(id)!.postId)).size).toBe(3);
  });

  it("запись на 12:00 не начнётся раньше 11:50, даже если пост свободен", () => {
    const e = estimateQueue([post("p1", 1)], [ticket({ id: "a", at: "12:00" })], NOW, { speed: 1 });
    expect(local(e.tickets.get("a")!.startAt)).toBe("11:50");
    expect(e.tickets.get("a")!.delayMinutes).toBe(-10);
  });

  it("машина в работе занимает пост до конца норматива", () => {
    const busy = ticket({ at: "09:40", status: "IN_SERVICE", postId: "p1", startedAt: T("09:40"), plannedMinutes: 60 });
    const a = ticket({ id: "a", at: "10:00", status: "ARRIVED" });
    const e = estimateQueue([post("p1", 1)], [busy, a], NOW, { speed: 1 });
    expect(local(e.tickets.get("a")!.startAt)).toBe("10:40");
    expect(e.tickets.get("a")!.delayMinutes).toBe(40);
  });

  it("пересидевшая норматив машина — ещё минимум 3 минуты", () => {
    const busy = ticket({ at: "09:00", status: "IN_SERVICE", postId: "p1", startedAt: T("09:00"), plannedMinutes: 30 });
    const a = ticket({ id: "a", at: "10:00", status: "ARRIVED" });
    const e = estimateQueue([post("p1", 1)], [busy, a], NOW, { speed: 1 });
    expect(local(e.tickets.get("a")!.startAt)).toBe("10:03");
  });

  it("вызванный клиент: время подхода + работа", () => {
    const called = ticket({ at: "09:50", status: "CALLED", postId: "p1", calledAt: T("09:59"), plannedMinutes: 30 });
    const a = ticket({ id: "a", at: "10:00", status: "ARRIVED" });
    const e = estimateQueue([post("p1", 1)], [called, a], NOW, { speed: 1 });
    expect(local(e.tickets.get("a")!.startAt)).toBe("10:33");
  });

  it("пауза поста до 10:45", () => {
    const tickets = ["a", "b"].map((id, i) => ticket({ id, at: "09:00", number: i + 1, status: "ARRIVED" }));
    const posts = [post("p1", 1), post("p2", 2, { status: "PAUSED", pausedUntil: T("10:45") })];
    const e = estimateQueue(posts, tickets, NOW, { speed: 1 });
    expect(local(e.tickets.get("a")!.startAt)).toBe("10:00");
    expect(local(e.tickets.get("b")!.startAt)).toBe("10:30"); // p1 освободится раньше, чем p2 вернётся
    expect(e.activePosts).toBe(2);
  });

  it("пауза без срока исключает пост; все посты стоят — прогноза нет", () => {
    const a = ticket({ id: "a", at: "09:00", status: "ARRIVED" });
    const paused = post("p2", 2, { status: "PAUSED", pausedUntil: null });
    expect(estimateQueue([post("p1", 1), paused], [a], NOW).activePosts).toBe(1);
    const none = estimateQueue([paused, post("p3", 3, { status: "OFF" })], [a], NOW);
    expect(none.unavailable).toBe(true);
    expect(none.tickets.size).toBe(0);
  });

  it("разные услуги: длинная работа держит пост", () => {
    const long = ticket({ id: "long", at: "09:00", number: 1, status: "ARRIVED", plannedMinutes: 90 });
    const s1 = ticket({ id: "s1", at: "09:00", number: 2, status: "ARRIVED", plannedMinutes: 15 });
    const s2 = ticket({ id: "s2", at: "09:00", number: 3, status: "ARRIVED", plannedMinutes: 15 });
    const e = estimateQueue([post("p1", 1), post("p2", 2)], [long, s1, s2], NOW, { speed: 1 });
    expect(local(e.tickets.get("s1")!.startAt)).toBe("10:00");
    expect(local(e.tickets.get("s2")!.startAt)).toBe("10:15"); // ушла на второй пост, не ждёт 90 минут
    expect(e.tickets.get("s2")!.postId).toBe(e.tickets.get("s1")!.postId);
  });

  it("смешение: приехавшие заполняют окно до записи, запись не сдвигается", () => {
    const booked = ticket({ id: "b", at: "10:30", number: 1 });
    const walk = ticket({ id: "w", at: "11:30", number: 2, status: "ARRIVED", plannedMinutes: 20 });
    const e = estimateQueue([post("p1", 1)], [booked, walk], NOW, { speed: 1 });
    expect(local(e.tickets.get("w")!.startAt)).toBe("10:00");
    expect(local(e.tickets.get("b")!.startAt)).toBe("10:20");
  });

  it("медленная работа сегодня (коэффициент 1.5) растягивает прогноз", () => {
    const tickets = ["a", "b"].map((id, i) => ticket({ id, at: "09:00", number: i + 1, status: "ARRIVED", plannedMinutes: 20 }));
    const e = estimateQueue([post("p1", 1)], tickets, NOW, { speed: 1.5 });
    expect(local(e.tickets.get("b")!.startAt)).toBe("10:30");
  });

  it("прогноз монотонен по очереди и диапазон содержит точку", () => {
    const tickets = Array.from({ length: 12 }, (_, i) =>
      ticket({ id: `m${i}`, at: "09:00", number: i + 1, status: "ARRIVED", plannedMinutes: 20 + (i % 3) * 15 }),
    );
    const e = estimateQueue([post("p1", 1), post("p2", 2)], tickets, NOW, { speed: 1 });
    let prev = 0;
    for (const t of tickets) {
      const est = e.tickets.get(t.id)!;
      expect(est.startAt.getTime()).toBeGreaterThanOrEqual(prev);
      expect(est.startFrom.getTime()).toBeLessThanOrEqual(est.startAt.getTime());
      expect(est.startTo.getTime()).toBeGreaterThanOrEqual(est.startAt.getTime());
      expect(est.startFrom.getTime()).toBeGreaterThanOrEqual(NOW.getTime());
      prev = est.startAt.getTime();
    }
  });

  it("диапазон округлён до 5 минут и расширяется с позицией", () => {
    const tickets = Array.from({ length: 6 }, (_, i) => ticket({ id: `r${i}`, at: "09:00", number: i + 1, status: "ARRIVED", plannedMinutes: 25 }));
    const e = estimateQueue([post("p1", 1)], tickets, NOW, { speed: 1 });
    const last = e.tickets.get("r5")!;
    expect(last.startFrom.getMinutes() % 5).toBe(0);
    expect(last.startTo.getMinutes() % 5).toBe(0);
    expect(uncertainty(0)).toBeLessThan(uncertainty(5));
    expect(uncertainty(100)).toBe(0.4);
  });

  it("разброс не больше 30 минут в каждую сторону, запись не раньше вызова", () => {
    const tickets = Array.from({ length: 10 }, (_, i) => ticket({ id: `w${i}`, at: "09:00", number: i + 1, status: "ARRIVED", plannedMinutes: 40 }));
    tickets.push(ticket({ id: "late", at: "12:30", number: 99, plannedMinutes: 40 }));
    const e = estimateQueue([post("p1", 1), post("p2", 2)], tickets, NOW, { speed: 1 });
    const last = e.tickets.get("w9")!;
    expect(last.startTo.getTime() - last.startAt.getTime()).toBeLessThanOrEqual(35 * 60000);
    expect(last.startAt.getTime() - last.startFrom.getTime()).toBeLessThanOrEqual(35 * 60000);
  });
});

describe("коэффициент скорости", () => {
  it("нет данных — 1.0", () => {
    expect(speedFactor([])).toBe(1);
  });

  it("медленно работают — коэффициент растёт, но мягко при малом числе машин", () => {
    const done = (i: number, actual: number) =>
      ticket({ at: "08:00", status: "DONE", plannedMinutes: 30, startedAt: T(`0${i}:00`), finishedAt: new Date(T(`0${i}:00`).getTime() + actual * 60000) });
    const one = speedFactor([done(1, 45)]);
    expect(one).toBeGreaterThan(1);
    expect(one).toBeLessThan(1.5);
    const many = speedFactor([1, 2, 3, 4, 5, 6, 7, 8].map((i) => done(i, 45)));
    expect(many).toBeGreaterThan(one);
    expect(many).toBeLessThanOrEqual(1.5);
  });

  it("ограничен сверху и снизу", () => {
    const t = (actual: number) =>
      Array.from({ length: 20 }, (_, i) =>
        ticket({ at: "08:00", status: "DONE", plannedMinutes: 10, startedAt: T("08:00"), finishedAt: new Date(T("08:00").getTime() + (actual + i * 0.001) * 60000) }),
      );
    expect(speedFactor(t(100))).toBe(1.8);
    expect(speedFactor(t(1))).toBe(0.6);
  });
});

describe("сглаживание на экране", () => {
  it("мелкие колебания не дёргают цифру", () => {
    expect(smoothMinutes(null, 30)).toBe(30);
    expect(smoothMinutes(30, 33)).toBe(30);
    expect(smoothMinutes(30, 36)).toBe(36);
  });
});

describe("статусы", () => {
  it("разрешённые и запрещённые переходы", () => {
    expect(applyAction("arrive", "BOOKED")).toBe("ARRIVED");
    expect(applyAction("call", "ARRIVED")).toBe("CALLED");
    expect(applyAction("start", "CALLED")).toBe("IN_SERVICE");
    expect(applyAction("finish", "IN_SERVICE")).toBe("DONE");
    expect(applyAction("requeue", "NO_SHOW")).toBe("ARRIVED");
    expect(applyAction("transfer", "IN_SERVICE")).toBe("IN_SERVICE");
    expect(canApply("finish", "ARRIVED")).toBe(false);
    expect(() => applyAction("cancel", "DONE")).toThrow();
  });
});
