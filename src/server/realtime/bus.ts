import { EventEmitter } from "node:events";

/**
 * Шина изменений очереди. Каждое изменение точки публикует её новую версию;
 * подписчики (SSE-каналы клиентов, мастеров, ТВ) перезапрашивают нужные им данные.
 *
 * Сейчас — в памяти процесса (одного Node-процесса достаточно для демо и первых точек).
 * Для нескольких инстансов реализация меняется на Redis pub/sub или Postgres LISTEN/NOTIFY
 * без изменения вызывающего кода.
 */
export interface QueueChange {
  pointId: string;
  version: number;
  /** Что произошло — подсказка клиентам (например, «CALLED» → звонок). */
  reason?: string;
  ticketIds?: string[];
}

export interface EventBus {
  publish(change: QueueChange): void;
  subscribe(pointId: string, listener: (change: QueueChange) => void): () => void;
  listenerCount(pointId: string): number;
}

class MemoryBus implements EventBus {
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(0); // сотни телефонов на одну точку — норма
  }

  publish(change: QueueChange) {
    this.emitter.emit(change.pointId, change);
  }

  subscribe(pointId: string, listener: (change: QueueChange) => void) {
    this.emitter.on(pointId, listener);
    return () => {
      this.emitter.off(pointId, listener);
    };
  }

  listenerCount(pointId: string) {
    return this.emitter.listenerCount(pointId);
  }
}

const g = globalThis as unknown as { shinkaBus?: EventBus };
export const bus: EventBus = g.shinkaBus ?? (g.shinkaBus = new MemoryBus());
