"use client";

/**
 * Звук и вибрация без файлов: сигнал синтезируется Web Audio API.
 * Браузеры разрешают звук только после касания экрана — поэтому unlockAudio()
 * вызывается при первом касании, а клиенту показывается подсказка «включите звук».
 */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

export function isAudioUnlocked() {
  return ctx?.state === "running";
}

export async function unlockAudio(): Promise<boolean> {
  const a = audio();
  if (!a) return false;
  if (a.state !== "running") {
    try {
      await a.resume();
    } catch {
      return false;
    }
  }
  // Пустой буфер — «прогрев» для iOS.
  const buf = a.createBuffer(1, 1, 22050);
  const src = a.createBufferSource();
  src.buffer = buf;
  src.connect(a.destination);
  src.start(0);
  return a.state === "running";
}

function tone(a: AudioContext, freq: number, start: number, dur: number, gain = 0.35) {
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = "triangle";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(g).connect(a.destination);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

/** Громкий сигнал вызова: «динь-дон-динь» ×2. */
export function playCallChime() {
  const a = audio();
  if (!a || a.state !== "running") return;
  const t = a.currentTime + 0.02;
  [0, 1.1].forEach((offset) => {
    tone(a, 1046.5, t + offset, 0.45);
    tone(a, 784, t + offset + 0.22, 0.45);
    tone(a, 1318.5, t + offset + 0.44, 0.7);
  });
}

/** Мягкий сигнал-напоминание. */
export function playSoftChime() {
  const a = audio();
  if (!a || a.state !== "running") return;
  const t = a.currentTime + 0.02;
  tone(a, 880, t, 0.35, 0.25);
  tone(a, 1174.7, t + 0.18, 0.5, 0.25);
}

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // iOS не поддерживает вибрацию из браузера — молча пропускаем.
  }
}

export const CALL_VIBRATION = [500, 200, 500, 200, 900];

/** Не гасить экран, пока клиент ждёт вызова (если браузер умеет). */
export async function keepScreenOn(): Promise<() => void> {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } };
    const lock = await nav.wakeLock?.request("screen");
    return () => void lock?.release().catch(() => {});
  } catch {
    return () => {};
  }
}
