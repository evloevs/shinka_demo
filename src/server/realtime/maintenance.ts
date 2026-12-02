import { expireTickets } from "@/server/queue/state";
import { bus } from "./bus";

/**
 * Пока на точку кто-то смотрит (есть SSE-подписчики), раз в 30 секунд
 * проверяем сгорание талонов. Нет зрителей — таймер останавливается.
 */
const g = globalThis as unknown as { shinkaTimers?: Map<string, NodeJS.Timeout> };
const timers = g.shinkaTimers ?? (g.shinkaTimers = new Map());

export function watchPoint(pointId: string) {
  if (timers.has(pointId)) return;
  const timer = setInterval(async () => {
    if (bus.listenerCount(pointId) === 0) {
      clearInterval(timer);
      timers.delete(pointId);
      return;
    }
    try {
      await expireTickets(pointId);
    } catch (e) {
      console.error("expireTickets", e);
    }
  }, 30_000);
  timer.unref?.();
  timers.set(pointId, timer);
}
