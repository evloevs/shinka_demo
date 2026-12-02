"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useQueueStream } from "@/hooks/use-queue-stream";

/** Перерисовывает серверную страницу при изменении очереди точки. */
export function LiveRefresh({ slug }: { slug: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useQueueStream(slug, {
    onChange: () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 300);
    },
  });
  return null;
}
