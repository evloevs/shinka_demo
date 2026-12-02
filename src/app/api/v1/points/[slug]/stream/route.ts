import { db } from "@/server/db";
import { bus } from "@/server/realtime/bus";
import { watchPoint } from "@/server/realtime/maintenance";

/**
 * Real-time канал точки (Server-Sent Events).
 * Шлёт событие `queue` с новой версией очереди при каждом изменении;
 * клиент сам решает, что перезапросить. Комментарий-пинг каждые 20 с
 * держит соединение через прокси мобильных операторов.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/points/[slug]/stream">) {
  const { slug } = await ctx.params;
  const point = await db.point.findUnique({ where: { slug }, select: { id: true, queueVersion: true } });
  if (!point) return new Response("Not found", { status: 404 });

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      send(`retry: 3000\n`);
      send(`event: queue\ndata: ${JSON.stringify({ version: point.queueVersion })}\n\n`);

      const unsubscribe = bus.subscribe(point.id, (change) => {
        send(`event: queue\ndata: ${JSON.stringify({ version: change.version, reason: change.reason, tickets: change.ticketIds })}\n\n`);
      });
      const ping = setInterval(() => send(`: ping\n\n`), 20_000);
      watchPoint(point.id);

      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
