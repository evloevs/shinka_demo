import { z } from "zod";
import {
  ACTIVE_STATUSES,
  applyAction,
  canApply,
  deferSortAt,
  localDateKey,
  parseKzPhone,
  parsePlate,
  positionOf,
  quote,
  serviceDayKey,
  SOON_THRESHOLD,
  VEHICLE_TYPES,
  type TicketAction,
} from "@/core";
import { db } from "@/server/db";
import { getCatalog, getPointBySlug, toPublicPoint } from "@/server/points/public";
import { getDaySlots } from "@/server/queue/availability";
import { expireTickets, loadQueueState } from "@/server/queue/state";
import { mutatePoint } from "@/server/realtime/mutate";
import { TicketError } from "./errors";
import { newTicketToken, nextTicketNumber } from "./number";

// ───────────────────────── Запись ─────────────────────────

export const createTicketSchema = z.object({
  plate: z.string().trim().min(1).max(20),
  plateOther: z.boolean().default(false),
  make: z.string().trim().max(40).nullish(),
  vehicleType: z.enum(VEHICLE_TYPES),
  radius: z.number().int().min(13).max(22).nullish(),
  services: z
    .array(z.object({ serviceId: z.string().min(1), qty: z.number().int().min(1).max(8).optional() }))
    .min(1)
    .max(6),
  start: z.iso.datetime(),
  phone: z.string().trim().max(30).nullish(),
  name: z.string().trim().max(60).nullish(),
  note: z.string().trim().max(300).nullish(),
});
export type CreateTicketInput = z.infer<typeof createTicketSchema>;

export interface CreateContext {
  deviceId: string | null;
  channel: "ONLINE" | "STAFF";
  staffId?: string | null;
  now?: Date;
}

export async function createTicket(slug: string, input: CreateTicketInput, ctx: CreateContext) {
  const now = ctx.now ?? new Date();
  const point = await getPointBySlug(slug);
  if (!point) throw new TicketError("NOT_FOUND", {}, 404);
  if (ctx.channel === "ONLINE" && point.mode === "CLOSED") throw new TicketError("POINT_CLOSED");

  const plate = parsePlate(input.plate, input.plateOther);
  if (!plate.ok) throw new TicketError("BAD_PLATE", { reason: plate.error });

  let phone: string | null = null;
  if (input.phone && input.phone.replace(/\D/g, "").length > 1) {
    const p = parseKzPhone(input.phone);
    if (!p.ok) throw new TicketError("BAD_PHONE", { reason: p.error });
    phone = p.e164;
  }

  // Цену и длительность всегда считаем на сервере.
  const catalog = await getCatalog(point.id);
  if (input.services.some((s) => !catalog.services.find((c) => c.id === s.serviceId))) {
    throw new TicketError("UNKNOWN_SERVICE");
  }
  const q = quote(catalog.services, catalog.rules, input.services, input.vehicleType, input.radius ?? null);

  // Один активный талон на госномер в точке (сначала гасим просроченные).
  await expireTickets(point.id, now);
  const existing = await db.ticket.findFirst({
    where: { pointId: point.id, plate: plate.canonical, status: { in: [...ACTIVE_STATUSES] } },
    orderBy: { scheduledAt: "asc" },
  });
  if (existing) {
    const sameDevice = !!ctx.deviceId && existing.deviceId === ctx.deviceId;
    throw new TicketError("DUPLICATE", {
      token: sameDevice || ctx.channel === "STAFF" ? existing.token : undefined,
      scheduledAt: existing.scheduledAt.toISOString(),
      number: existing.number,
    });
  }

  // Лимит активных талонов с одного устройства.
  if (ctx.channel === "ONLINE" && ctx.deviceId) {
    const count = await db.ticket.count({
      where: { pointId: point.id, deviceId: ctx.deviceId, status: { in: [...ACTIVE_STATUSES] } },
    });
    if (count >= point.deviceTicketLimit) throw new TicketError("DEVICE_LIMIT", { limit: point.deviceTicketLimit });
  }

  // Время ещё свободно?
  const start = new Date(input.start);
  const date = localDateKey(start, point.timezone);
  const day = await getDaySlots(point, date, q.minutes, ctx.channel, now);
  const slot = day.slots.find((s) => s.start.getTime() === start.getTime());
  if (!slot || !slot.available) throw new TicketError("SLOT_TAKEN", { date });

  const serviceDay = serviceDayKey(start, point.timezone, point.numberResetTime);

  const { value: ticket } = await mutatePoint(
    point.id,
    "CREATED",
    async (tx) => {
      const client = phone
        ? await tx.client.upsert({
            where: { orgId_phone: { orgId: point.orgId, phone } },
            create: { orgId: point.orgId, phone, name: input.name || null },
            update: input.name ? { name: input.name } : {},
          })
        : null;
      const vehicleData = {
        plateDisplay: plate.display,
        plateKind: plate.kind,
        make: input.make || null,
        vehicleType: input.vehicleType,
        radius: input.radius ?? null,
      };
      const vehicle = await tx.vehicle.upsert({
        where: { orgId_plate: { orgId: point.orgId, plate: plate.canonical } },
        create: { orgId: point.orgId, plate: plate.canonical, clientId: client?.id, ...vehicleData },
        update: { ...vehicleData, ...(client ? { clientId: client.id } : {}) },
      });
      const number = await nextTicketNumber(tx, point.id, serviceDay);
      const ticket = await tx.ticket.create({
        data: {
          pointId: point.id,
          serviceDay,
          number,
          token: newTicketToken(),
          deviceId: ctx.deviceId,
          source: ctx.channel,
          status: "BOOKED",
          scheduledAt: start,
          sortAt: start,
          plannedMinutes: q.minutes,
          vehicleId: vehicle.id,
          clientId: client?.id ?? vehicle.clientId,
          plate: plate.canonical,
          plateDisplay: plate.display,
          make: vehicle.make,
          vehicleType: input.vehicleType,
          radius: input.radius ?? null,
          phone,
          note: input.note || null,
          estimatedTotal: q.total,
          items: {
            create: q.lines.map((l) => ({
              serviceId: l.serviceId,
              qty: l.qty,
              unitPrice: l.unitPrice,
              price: l.price,
              minutes: l.minutes,
            })),
          },
        },
      });
      await tx.event.create({
        data: {
          pointId: point.id,
          ticketId: ticket.id,
          staffId: ctx.staffId ?? null,
          actor: ctx.channel === "STAFF" ? "STAFF" : "CLIENT",
          type: "TICKET_CREATED",
          payload: { total: q.total, minutes: q.minutes },
        },
      });
      return ticket;
    },
    (t) => [t.id],
  );

  return { token: ticket.token, number: ticket.number };
}

// ───────────────────────── «Мой талон» ─────────────────────────

/** «Скоро ваша очередь» — не только по числу машин, но и по времени. */
const SOON_WAIT_MINUTES = 20;

const maskPhone = (e164: string | null) => (e164 ? `+7 ••• ••• ${e164.slice(-4, -2)} ${e164.slice(-2)}` : null);

export async function getTicketView(token: string, now = new Date()) {
  const found = await db.ticket.findUnique({ where: { token }, select: { pointId: true } });
  if (!found) return null;
  await expireTickets(found.pointId, now);

  const ticket = await db.ticket.findUniqueOrThrow({
    where: { token },
    include: { items: { include: { service: true } }, post: true, point: true },
  });
  const state = await loadQueueState(ticket.pointId, now);
  const isToday = ticket.serviceDay === state.today;
  const est = isToday ? state.estimate.tickets.get(ticket.id) : undefined;
  const pos = isToday ? positionOf(state.states, ticket.id) : null;

  const items = ticket.items
    .filter((i) => i.kind === (ticket.items.some((x) => x.kind === "ACTUAL") ? "ACTUAL" : "PLANNED"))
    .map((i) => ({
      code: i.service.code,
      nameRu: i.service.nameRu,
      nameKk: i.service.nameKk,
      qty: i.qty,
      unit: i.service.unit,
      price: i.price,
    }));

  const inService = state.tickets.filter((t) => t.status === "IN_SERVICE" || t.status === "CALLED").length;

  return {
    serverNow: now.toISOString(),
    version: state.point.queueVersion,
    point: toPublicPoint(ticket.point),
    ticket: {
      token: ticket.token,
      number: ticket.number,
      status: ticket.status,
      source: ticket.source,
      plateDisplay: ticket.plateDisplay,
      make: ticket.make,
      vehicleType: ticket.vehicleType,
      radius: ticket.radius,
      scheduledAt: ticket.scheduledAt.toISOString(),
      plannedMinutes: ticket.plannedMinutes,
      items,
      estimatedTotal: ticket.estimatedTotal,
      totalAmount: ticket.totalAmount,
      postNumber: ticket.post?.number ?? null,
      postName: ticket.post?.name ?? null,
      calledAt: ticket.calledAt?.toISOString() ?? null,
      startedAt: ticket.startedAt?.toISOString() ?? null,
      finishedAt: ticket.finishedAt?.toISOString() ?? null,
      callCount: ticket.callCount,
      away: ticket.away,
      notifyAhead: ticket.notifyAhead,
      skipCount: ticket.skipCount,
      rating: ticket.rating,
      phone: maskPhone(ticket.phone),
      note: ticket.note,
    },
    live: {
      isToday,
      ahead: pos?.ahead ?? null,
      soon: pos !== null && pos.ahead <= SOON_THRESHOLD && (est?.waitFromMinutes ?? Infinity) <= SOON_WAIT_MINUTES,
      unavailable: state.estimate.unavailable,
      startAt: est?.startAt.toISOString() ?? null,
      startFrom: est?.startFrom.toISOString() ?? null,
      startTo: est?.startTo.toISOString() ?? null,
      waitFromMinutes: est?.waitFromMinutes ?? null,
      waitToMinutes: est?.waitToMinutes ?? null,
      delayMinutes: est?.delayMinutes ?? null,
      waiting: state.estimate.waitingCount,
      inService,
      activePosts: state.estimate.activePosts,
      totalPosts: state.posts.length,
      /** Ожидаемое окончание работ для статуса «в работе». */
      finishAt:
        ticket.status === "IN_SERVICE" && ticket.startedAt
          ? new Date(ticket.startedAt.getTime() + ticket.plannedMinutes * state.estimate.speed * 60000).toISOString()
          : null,
    },
  };
}
export type TicketView = NonNullable<Awaited<ReturnType<typeof getTicketView>>>;

// ───────────────────────── Действия клиента ─────────────────────────

export const clientActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("arrive") }),
  z.object({ action: z.literal("defer"), cars: z.number().int().min(1).max(3) }),
  z.object({ action: z.literal("away"), notifyAhead: z.number().int().min(1).max(10) }),
  z.object({ action: z.literal("back") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("rate"), rating: z.number().int().min(1).max(5), feedback: z.string().trim().max(500).nullish() }),
]);
export type ClientAction = z.infer<typeof clientActionSchema>;

export async function applyClientAction(token: string, input: ClientAction, now = new Date()) {
  const ticket = await db.ticket.findUnique({ where: { token }, include: { point: true } });
  if (!ticket) throw new TicketError("NOT_FOUND", {}, 404);
  const { point } = ticket;

  const ensure = (action: TicketAction) => {
    if (!canApply(action, ticket.status)) throw new TicketError("ACTION_NOT_ALLOWED", { status: ticket.status });
  };

  switch (input.action) {
    case "arrive": {
      ensure("arrive");
      await mutatePoint(point.id, "ARRIVED", async (tx) => {
        await tx.ticket.update({
          where: { id: ticket.id },
          data: { status: applyAction("arrive", ticket.status), arrivedAt: now, away: false },
        });
        await tx.event.create({ data: { pointId: point.id, ticketId: ticket.id, actor: "CLIENT", type: "ARRIVED" } });
      });
      return;
    }
    case "defer": {
      ensure("defer");
      if (ticket.skipCount >= point.skipAheadMax) throw new TicketError("SKIP_LIMIT", { max: point.skipAheadMax });
      const state = await loadQueueState(point.id, now);
      const sortAt = deferSortAt(state.states, ticket.id, input.cars);
      if (!sortAt) throw new TicketError("ACTION_NOT_ALLOWED", { reason: "LAST_IN_QUEUE" });
      await mutatePoint(point.id, "DEFERRED", async (tx) => {
        await tx.ticket.update({ where: { id: ticket.id }, data: { sortAt, skipCount: { increment: 1 } } });
        await tx.event.create({
          data: { pointId: point.id, ticketId: ticket.id, actor: "CLIENT", type: "DEFERRED", payload: { cars: input.cars } },
        });
      });
      return;
    }
    case "away":
    case "back": {
      if (!["BOOKED", "ARRIVED"].includes(ticket.status)) throw new TicketError("ACTION_NOT_ALLOWED");
      const away = input.action === "away";
      await mutatePoint(point.id, away ? "AWAY" : "BACK", async (tx) => {
        await tx.ticket.update({
          where: { id: ticket.id },
          data: { away, notifyAhead: away ? input.notifyAhead : null },
        });
        await tx.event.create({
          data: { pointId: point.id, ticketId: ticket.id, actor: "CLIENT", type: away ? "AWAY" : "BACK", payload: away ? { notifyAhead: input.notifyAhead } : undefined },
        });
      });
      return;
    }
    case "cancel": {
      ensure("cancel");
      await mutatePoint(point.id, "CANCELLED", async (tx) => {
        await tx.ticket.update({
          where: { id: ticket.id },
          data: { status: applyAction("cancel", ticket.status), closedAt: now },
        });
        await tx.event.create({ data: { pointId: point.id, ticketId: ticket.id, actor: "CLIENT", type: "CANCELLED" } });
      });
      return;
    }
    case "rate": {
      if (ticket.status !== "DONE") throw new TicketError("ACTION_NOT_ALLOWED");
      await db.ticket.update({ where: { id: ticket.id }, data: { rating: input.rating, feedback: input.feedback || null } });
      await db.event.create({
        data: { pointId: point.id, ticketId: ticket.id, actor: "CLIENT", type: "RATED", payload: { rating: input.rating } },
      });
      return;
    }
  }
}

/** Активные талоны этого устройства в точке — для восстановления после повторного скана. */
export async function findDeviceTickets(pointId: string, deviceId: string | null) {
  if (!deviceId) return [];
  return db.ticket.findMany({
    where: { pointId, deviceId, status: { in: [...ACTIVE_STATUSES] } },
    orderBy: { scheduledAt: "asc" },
    select: { token: true, number: true, scheduledAt: true, status: true, plateDisplay: true },
  });
}
