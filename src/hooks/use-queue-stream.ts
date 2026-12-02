"use client";

import { useEffect, useRef, useState } from "react";

export type StreamStatus = "connecting" | "live" | "polling";

interface Options {
  /** Вызывается, когда версия очереди изменилась (или при переходе на опрос — по таймеру). */
  onChange: (info: { version: number | null; reason?: string; tickets?: string[] }) => void;
  pollMs?: number;
  /** Периодическое обновление даже без событий — прогноз зависит от времени. */
  refreshMs?: number;
  enabled?: boolean;
}

/**
 * Подписка на изменения очереди точки: SSE + запасной опрос.
 * Если за 25 с не пришло ни события, ни пинга (прокси «съел» соединение)
 * или EventSource недоступен — опрашиваем раз в 10 с, а SSE продолжает переподключаться.
 */
export function useQueueStream(slug: string, { onChange, pollMs = 10_000, refreshMs = 60_000, enabled = true }: Options) {
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const cb = useRef(onChange);
  const version = useRef<number | null>(null);

  useEffect(() => {
    cb.current = onChange;
  });

  useEffect(() => {
    if (!enabled) return;
    let es: EventSource | null = null;
    let lastSignal = Date.now();
    let polling = false;

    const setPolling = (on: boolean) => {
      polling = on;
      setStatus(on ? "polling" : "live");
    };

    if (typeof EventSource !== "undefined") {
      es = new EventSource(`/api/v1/points/${encodeURIComponent(slug)}/stream`);
      es.addEventListener("open", () => {
        lastSignal = Date.now();
        setPolling(false);
      });
      es.addEventListener("queue", (e) => {
        lastSignal = Date.now();
        if (polling) setPolling(false);
        try {
          const data = JSON.parse((e as MessageEvent).data) as { version: number; reason?: string; tickets?: string[] };
          if (version.current !== null && data.version !== version.current) cb.current(data);
          version.current = data.version;
        } catch {}
      });
      es.addEventListener("error", () => setPolling(true));
    } else {
      setPolling(true);
    }

    const watchdog = setInterval(() => {
      if (!polling && Date.now() - lastSignal > 25_000 && es?.readyState !== EventSource.OPEN) setPolling(true);
    }, 5_000);
    const poll = setInterval(() => {
      if (polling) cb.current({ version: null });
    }, pollMs);
    const refresh = setInterval(() => cb.current({ version: null }), refreshMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") cb.current({ version: null });
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);

    return () => {
      es?.close();
      clearInterval(watchdog);
      clearInterval(poll);
      clearInterval(refresh);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [slug, pollMs, refreshMs, enabled]);

  return status;
}
