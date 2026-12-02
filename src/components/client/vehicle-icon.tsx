import type { VehicleType } from "@/core/types";

/** Простые силуэты кузовов (вид сбоку) — понятнее слов, особенно на улице. */
const PATHS: Record<VehicleType, string> = {
  CAR: "M6 30h4a5 5 0 0 1 10 0h20a5 5 0 0 1 10 0h4v-6c0-2-1.5-3.5-3.5-4l-8-1.5-6.5-6c-1-1-2.4-1.5-3.8-1.5H20c-1.6 0-3 .7-4 1.9L11 19l-3.5.8C6 20.2 5 21.5 5 23v7z",
  CROSSOVER:
    "M5 31h5a5 5 0 0 1 10 0h20a5 5 0 0 1 10 0h5v-8c0-2-1.4-3.6-3.3-4l-7.7-1.5-5.5-6c-1-1-2.3-1.5-3.7-1.5H18c-1.7 0-3.2.8-4.2 2.1L9.5 17.5l-2.6.6C5.8 18.4 5 19.4 5 20.6V31z",
  SUV: "M4 31h6a5 5 0 0 1 10 0h20a5 5 0 0 1 10 0h6v-9c0-1.7-1.2-3.2-2.9-3.6L48 17l-3-7.2c-.6-1.4-2-2.3-3.5-2.3H12c-1.7 0-3.1 1.2-3.4 2.9L7.4 17H6c-1.1 0-2 .9-2 2v12z",
  MINIVAN:
    "M4 31h6a5 5 0 0 1 10 0h20a5 5 0 0 1 10 0h6v-9.5c0-1.4-.8-2.6-2-3.2L50 16l-6-7.6C43.2 7.5 42 7 40.8 7H8c-2.2 0-4 1.8-4 4v20z",
  TRUCK: "M3 31h5a5 5 0 0 1 10 0h18a5 5 0 0 1 10 0h11v-9l-5-8.5c-.7-1.2-2-2-3.4-2H40V6H6c-1.7 0-3 1.3-3 3v22z",
};

export function VehicleIcon({ type, className }: { type: VehicleType; className?: string }) {
  return (
    <svg viewBox="0 0 60 38" className={className} aria-hidden>
      <path d={PATHS[type]} fill="currentColor" />
      <circle cx="15" cy="31" r="4" fill="currentColor" />
      <circle cx="45" cy="31" r="4" fill="currentColor" />
    </svg>
  );
}
