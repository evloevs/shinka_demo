import { z } from "zod";
import { applyAction, canApply, pickNext, requeueSortAt, type TicketAction } from "@/core";
import { db } from "@/server/db";
import { loadQueueState } from "@/server/queue/state";
import { mutatePoint } from "@/server/realtime/mutate";
import { TicketError } from "./errors";

/**
 * Действия мастера/администратора. Экран мастера (этап 3) вызывает их через API.
 * Все действия идут через mutatePoint → все экраны обновляются в реальном времени.
 */

export interface StaffContext {
  pointId: string;
  staffId?: string | null;
  now?: Date;
}

/** «Вызвать следующего» на пост. */
export async function callNext(postId: string, ctx: StaffContext) {
  const now = ctx.now ?? new Date();
  const post = await db.post.findFirst({ where: { id: postId, pointId: ctx.pointId } });
  if (!post) throw new TicketError("NOT_FOUND", {}, 404);
  const busy = await db.ticket.findFirst({ where: { postId, status: { in: ["CALLED", "IN_SERVICE"] } } });
  if (busy) throw new TicketError("ACTION_NOT_ALLOWED", { reason: "POST_BUSY", number: busy.number });

  const state = await loadQueueState(ctx.pointId, now);
  const next = pickNext(state.states, now, { callAheadMinutes: state.point.callAheadMinutes });
  if (!next) throw new TicketError("NOBODY_TO_CALL");
  return callTicket(next.id, postId, ctx);
}

/** Вызвать конкретного клиента на пост. */
export async function callTicket(ticketId: string, postId: string, ctx: StaffContext) {
  const now = ctx.now ?? new Date();
  const ticket = await getTicket(ticketId, ctx.pointId);
  ensure("call", ticket.status);
  await mutatePoint(
    ctx.pointId,
    "CALLED",
    async (tx) => {
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { status: "CALLED", postId, calledAt: now, callCount: { increment: 1 }, away: false },
      });
      await event(tx, ctx, ticket.id, "CALLED", postId);
    },
    () => [ticket.id],
  );
  return { ticketId: ticket.id, number: ticket.number };
}

const staffActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("recall") }),
  z.object({ action: z.literal("start"), postId: z.string().optional() }),
  z.object({
    action: z.literal("finish"),
    items: z.array(z.object({ serviceId: z.string(), qty: z.number().int().min(1).max(8), price: z.number().int().min(0) })).optional(),
  }),
  z.object({ action: z.literal("noShow") }),
  z.object({ action: z.literal("requeue"), after: z.number().int().min(0).max(10).default(2) }),
  z.object({ action: z.literal("transfer"), postId: z.string() }),
  z.object({ action: z.literal("arrive") }),
  z.object({ action: z.literal("cancel") }),
]);
export { staffActionSchema };
export type StaffAction = z.infer<typeof staffActionSchema>;

export async function applyStaffAction(ticketId: string, input: StaffAction, ctx: StaffContext) {
  const now = ctx.now ?? new Date();
  const ticket = await getTicket(ticketId, ctx.pointId);
  const map: Record<StaffAction["action"], TicketAction> = {
    recall: "recall",
    start: "start",
    finish: "finish",
    noShow: "noShow",
    requeue: "requeue",
    transfer: "transfer",
    arrive: "arrive",
    cancel: "cancel",
  };
  ensure(map[input.action], ticket.status);

  // Позицию для «вернуть в очередь» считаем до транзакции (чтение вне записи).
  const requeueAt =
    input.action === "requeue"
      ? requeueSortAt((await loadQueueState(ctx.pointId, now)).states, ticket.id, input.after, now)
      : null;

  await mutatePoint(
    ctx.pointId,
    input.action.toUpperCase(),
    async (tx) => {
      switch (input.action) {
        case "recall":
          await tx.ticket.update({ where: { id: ticket.id }, data: { calledAt: now, callCount: { increment: 1 } } });
          await event(tx, ctx, ticket.id, "RECALLED", ticket.postId);
          break;
        case "start":
          await tx.ticket.update({
            where: { id: ticket.id },
            data: {
              status: "IN_SERVICE",
              startedAt: now,
              arrivedAt: ticket.arrivedAt ?? now,
              postId: input.postId ?? ticket.postId,
            },
          });
          await event(tx, ctx, ticket.id, "STARTED", input.postId ?? ticket.postId);
          break;
        case "finish": {
          let total = ticket.estimatedTotal;
          if (input.items?.length) {
            const services = await tx.service.findMany({ where: { id: { in: input.items.map((i) => i.serviceId) } } });
            await tx.ticketItem.createMany({
              data: input.items.map((i) => ({
                ticketId: ticket.id,
                serviceId: i.serviceId,
                kind: "ACTUAL" as const,
                qty: i.qty,
                unitPrice: i.price,
                price: i.price * i.qty,
                minutes: (services.find((s) => s.id === i.serviceId)?.baseMinutes ?? 0) * i.qty,
              })),
            });
            total = input.items.reduce((s, i) => s + i.price * i.qty, 0);
          }
          await tx.ticket.update({
            where: { id: ticket.id },
            data: { status: "DONE", finishedAt: now, totalAmount: total },
          });
          await event(tx, ctx, ticket.id, "DONE", ticket.postId, { total });
          break;
        }
        case "noShow":
          await tx.ticket.update({ where: { id: ticket.id }, data: { status: "NO_SHOW", closedAt: now } });
          await event(tx, ctx, ticket.id, "NO_SHOW", ticket.postId);
          break;
        case "requeue": {
          const sortAt = requeueAt!;
          await tx.ticket.update({
            where: { id: ticket.id },
            data: { status: applyAction("requeue", ticket.status), sortAt, postId: null, calledAt: null, closedAt: null },
          });
          await event(tx, ctx, ticket.id, "REQUEUED", ticket.postId, { after: input.after });
          break;
        }
        case "transfer":
          await tx.ticket.update({ where: { id: ticket.id }, data: { postId: input.postId } });
          await event(tx, ctx, ticket.id, "TRANSFERRED", input.postId, { from: ticket.postId });
          break;
        case "arrive":
          await tx.ticket.update({ where: { id: ticket.id }, data: { status: "ARRIVED", arrivedAt: now } });
          await event(tx, ctx, ticket.id, "ARRIVED", null);
          break;
        case "cancel":
          await tx.ticket.update({ where: { id: ticket.id }, data: { status: "CANCELLED", closedAt: now } });
          await event(tx, ctx, ticket.id, "CANCELLED", null);
          break;
      }
    },
    () => [ticket.id],
  );
}

/** Пауза поста (обед, сломался подъёмник). minutes = null — до ручного снятия. */
export async function setPostPause(postId: string, pause: { minutes: number | null; reason?: string } | null, ctx: StaffContext) {
  const now = ctx.now ?? new Date();
  const post = await db.post.findFirst({ where: { id: postId, pointId: ctx.pointId } });
  if (!post) throw new TicketError("NOT_FOUND", {}, 404);
  await mutatePoint(ctx.pointId, pause ? "POST_PAUSED" : "POST_RESUMED", async (tx) => {
    await tx.post.update({
      where: { id: postId },
      data: pause
        ? {
            status: "PAUSED",
            pauseReason: pause.reason ?? null,
            pausedUntil: pause.minutes ? new Date(now.getTime() + pause.minutes * 60000) : null,
          }
        : { status: "ACTIVE", pauseReason: null, pausedUntil: null },
    });
    await event(tx, ctx, null, pause ? "POST_PAUSED" : "POST_RESUMED", postId, pause ?? undefined);
  });
}

// ───────────────────────── helpers ─────────────────────────

async function getTicket(ticketId: string, pointId: string) {
  const ticket = await db.ticket.findFirst({ where: { id: ticketId, pointId } });
  if (!ticket) throw new TicketError("NOT_FOUND", {}, 404);
  return ticket;
}

function ensure(action: TicketAction, status: Parameters<typeof canApply>[1]) {
  if (!canApply(action, status)) throw new TicketError("ACTION_NOT_ALLOWED", { status, action });
}

type Tx = Parameters<Parameters<typeof mutatePoint>[2]>[0];

function event(
  tx: Tx,
  ctx: StaffContext,
  ticketId: string | null,
  type: string,
  postId: string | null | undefined,
  payload?: Record<string, unknown>,
) {
  return tx.event.create({
    data: {
      pointId: ctx.pointId,
      ticketId,
      postId: postId ?? null,
      staffId: ctx.staffId ?? null,
      actor: "STAFF",
      type,
      payload: payload as never,
    },
  });
}
