"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { VehicleIcon } from "./vehicle-icon";

/**
 * Живая шкала очереди: ваша машина, машины перед вами и посты.
 * Когда мастер забирает очередную машину, она «уезжает» на пост,
 * а остальные плавно подтягиваются вперёд.
 */
export function QueueLane({
  ahead,
  activePosts,
  totalPosts,
  busyPosts,
  youLabel,
  postsLabel,
}: {
  ahead: number;
  activePosts: number;
  totalPosts: number;
  busyPosts: number;
  youLabel: string;
  postsLabel: string;
}) {
  // Стабильные ключи: обслуженные машины уходят из «головы» очереди.
  const [track, setTrack] = useState({ prev: ahead, served: 0 });
  if (track.prev !== ahead) {
    setTrack({ prev: ahead, served: track.served + Math.max(0, track.prev - ahead) });
  }

  const MAX = 3;
  const shown = Math.min(ahead, MAX);
  const hidden = ahead - shown;
  // Ближайшие к постам — с наименьшим номером; рисуем справа.
  const ids = Array.from({ length: shown }, (_, i) => track.served + i).reverse();

  return (
    <div className="rounded-[22px] bg-paper p-3">
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 items-end justify-end gap-1.5 overflow-hidden">
          <motion.div layout transition={{ type: "spring", stiffness: 300, damping: 30 }} className="flex shrink-0 flex-col items-center gap-1">
            <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: "var(--brand)", color: "var(--on-brand)" }}>
              {youLabel}
            </span>
            <VehicleIcon type="CAR" className="h-6 w-10 text-ink" />
          </motion.div>
          {hidden > 0 && (
            <motion.span layout className="mb-1.5 shrink-0 rounded-full bg-black/[0.07] px-2 py-1 text-xs font-bold text-ink/60">
              +{hidden}
            </motion.span>
          )}
          <AnimatePresence initial={false} mode="popLayout">
            {ids.map((id) => (
              <motion.div
                key={id}
                layout
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 40, scale: 0.8 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="shrink-0"
              >
                <VehicleIcon type="CAR" className="h-6 w-10 text-ink/25" />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1 border-l-2 border-dashed border-black/15 pl-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-ink/45">{postsLabel}</span>
          <div className="flex gap-1">
            {Array.from({ length: totalPosts }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "grid h-7 w-6 place-items-center rounded-md text-[11px] font-bold",
                  i >= activePosts ? "bg-black/[0.06] text-ink/25" : i < busyPosts ? "bg-ink text-white" : "bg-emerald-500 text-white",
                )}
              >
                {i + 1}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
