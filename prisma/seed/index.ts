/**
 * Демо-данные: две вымышленные точки с прайсом, постами, персоналом,
 * клиентами, хранением шин и «живым» днём (12–14 записей вокруг текущего времени).
 *
 * Запуск: npm run db:seed (идемпотентно — полностью пересоздаёт данные).
 */
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../../src/generated/prisma/client";
import type { TicketStatus, VehicleType } from "../../src/generated/prisma/enums";
import { parsePlate } from "../../src/core/vehicle/plate";
import { quote, type PriceRuleDef, type ServiceDef } from "../../src/core/pricing/price";
import { serviceDayKey } from "../../src/core/time/service-day";
import { addMinutes } from "../../src/core/time/zoned";
import { hashSecret } from "../../src/server/auth/hash";
import { newTicketToken } from "../../src/server/tickets/number";
import { buildRules, SERVICES } from "./catalog";

const db = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }),
});

// ───────────────────────── Описание точек ─────────────────────────

interface PointDef {
  orgName: string;
  slug: string;
  name: string;
  nameKk: string;
  city: string;
  address: string;
  addressKk: string;
  lat: number;
  lng: number;
  phone: string;
  whatsapp: string;
  telegram: string;
  brandColor: string;
  accentColor: string;
  hours: Record<number, { open: string; close: string } | null>;
  posts: { number: number; name: string; acceptsOnline: boolean }[];
  priceK: number;
  plateRegion: string;
  staff: { name: string; phone: string; role: "OWNER" | "ADMIN" | "MASTER" }[];
}

const everyDay = (open: string, close: string) =>
  Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { open, close }]));

const POINTS: PointDef[] = [
  {
    orgName: "ИП «Шина-Сервис Алатау»",
    slug: "raiymbek",
    name: "Шиномонтаж на Райымбека",
    nameKk: "Райымбек даңғылындағы шиномонтаж",
    city: "Алматы",
    address: "пр. Райымбека, 348/2 (въезд со двора)",
    addressKk: "Райымбек даңғылы, 348/2 (кіреберіс ауладан)",
    lat: 43.2705,
    lng: 76.8582,
    phone: "+77273390148",
    whatsapp: "+77017250148",
    telegram: "shina_raiymbek",
    brandColor: "#FFC400",
    accentColor: "#111111",
    hours: everyDay("08:00", "21:00"),
    posts: [
      { number: 1, name: "Пост 1", acceptsOnline: true },
      { number: 2, name: "Пост 2", acceptsOnline: true },
      { number: 3, name: "Пост 3", acceptsOnline: false },
    ],
    priceK: 1,
    plateRegion: "02",
    staff: [
      { name: "Ержан Сапаров", phone: "+77010000001", role: "OWNER" },
      { name: "Айгерим Жунусова", phone: "+77010000002", role: "ADMIN" },
      { name: "Дамир", phone: "+77010000003", role: "MASTER" },
      { name: "Руслан", phone: "+77010000004", role: "MASTER" },
      { name: "Серик", phone: "+77010000005", role: "MASTER" },
    ],
  },
  {
    orgName: "ТОО «TyrePro»",
    slug: "tyrepro-astana",
    name: "TyrePro Астана",
    nameKk: "TyrePro Астана",
    city: "Астана",
    address: "ул. Сыганак, 29, бокс 4",
    addressKk: "Сығанақ көшесі, 29, 4-бокс",
    lat: 51.1267,
    lng: 71.4307,
    phone: "+77172790233",
    whatsapp: "+77477900233",
    telegram: "tyrepro_astana",
    brandColor: "#2563EB",
    accentColor: "#0B1220",
    hours: { ...everyDay("09:00", "20:00"), 0: { open: "10:00", close: "18:00" } },
    posts: [
      { number: 1, name: "Пост 1", acceptsOnline: true },
      { number: 2, name: "Пост 2", acceptsOnline: true },
      { number: 3, name: "Пост 3", acceptsOnline: true },
      { number: 4, name: "Грузовой", acceptsOnline: false },
    ],
    priceK: 1.1,
    plateRegion: "01",
    staff: [
      { name: "Асель Нурланова", phone: "+77010000011", role: "OWNER" },
      { name: "Тимур Ахметов", phone: "+77010000012", role: "ADMIN" },
      { name: "Бауыржан", phone: "+77010000013", role: "MASTER" },
      { name: "Олжас", phone: "+77010000014", role: "MASTER" },
      { name: "Виталий", phone: "+77010000015", role: "MASTER" },
      { name: "Нурлан", phone: "+77010000016", role: "MASTER" },
    ],
  },
];

// ───────────────────────── Машины ─────────────────────────

interface CarDef {
  plate: string; // без кода региона, регион подставим по точке
  make: string;
  type: VehicleType;
  radius: number;
  name?: string;
  phone?: string;
}

const CARS: CarDef[] = [
  { plate: "512 KAA", make: "Toyota Camry", type: "CAR", radius: 17, name: "Арман", phone: "+77015124411" },
  { plate: "087 BSM", make: "Hyundai Tucson", type: "CROSSOVER", radius: 18, name: "Динара", phone: "+77078870231" },
  { plate: "330 ERA", make: "Kia Sportage", type: "CROSSOVER", radius: 17, phone: "+77475553021" },
  { plate: "741 AHT", make: "Chevrolet Cobalt", type: "CAR", radius: 15 },
  { plate: "909 LXR", make: "Lexus RX 350", type: "SUV", radius: 20, name: "Марат", phone: "+77019090909" },
  { plate: "218 OKN", make: "Lada Granta", type: "CAR", radius: 14, phone: "+77712184455" },
  { plate: "604 VWP", make: "Volkswagen Polo", type: "CAR", radius: 15, name: "Елена", phone: "+77056043322" },
  { plate: "777 PRD", make: "Toyota Land Cruiser Prado", type: "SUV", radius: 18, name: "Нурсултан", phone: "+77777770777" },
  { plate: "145 ACC", make: "Hyundai Accent", type: "CAR", radius: 15, phone: "+77021451200" },
  { plate: "392 RAV", make: "Toyota RAV4", type: "CROSSOVER", radius: 18, name: "Гульнара", phone: "+77013923388" },
  { plate: "058 HVL", make: "Haval Jolion", type: "CROSSOVER", radius: 18 },
  { plate: "263 CHT", make: "Chery Tiggo 7 Pro", type: "CROSSOVER", radius: 18, phone: "+77762634410" },
  { plate: "811 SPR", make: "Mercedes-Benz Sprinter", type: "MINIVAN", radius: 16, name: "Ахмет", phone: "+77018115500" },
  { plate: "426 KDS", make: "Kia K5", type: "CAR", radius: 18, phone: "+77074262090" },
];

/** Сценарий дня: смещение записи от «сейчас» (мин), статус, услуги. */
interface Slot {
  at: number;
  status: TicketStatus;
  services: { code: string; qty?: number }[];
  post?: number;
  source?: "ONLINE" | "STAFF";
  startedAgo?: number;
  calledAgo?: number;
  actual?: number; // для DONE: фактическая длительность, мин
  rating?: number;
}

const DAY_PLAN: Slot[] = [
  { at: -150, status: "DONE", services: [{ code: "seasonal_own" }], post: 1, actual: 38, rating: 5 },
  { at: -120, status: "DONE", services: [{ code: "seasonal_rims" }], post: 2, actual: 22, rating: 5 },
  { at: -90, status: "DONE", services: [{ code: "puncture" }], post: 3, actual: 18, source: "STAFF" },
  { at: -60, status: "NO_SHOW", services: [{ code: "seasonal_own" }] },
  { at: -30, status: "IN_SERVICE", services: [{ code: "seasonal_own" }], post: 1, startedAgo: 25 },
  { at: -20, status: "IN_SERVICE", services: [{ code: "seasonal_own" }, { code: "storage" }], post: 2, startedAgo: 12 },
  { at: -10, status: "CALLED", services: [{ code: "seasonal_rims" }], post: 3, calledAgo: 2, source: "STAFF" },
  { at: 0, status: "ARRIVED", services: [{ code: "seasonal_own" }] },
  { at: 0, status: "ARRIVED", services: [{ code: "balancing", qty: 4 }], source: "STAFF" },
  { at: 30, status: "BOOKED", services: [{ code: "seasonal_own" }] },
  { at: 30, status: "ARRIVED", services: [{ code: "puncture", qty: 2 }], source: "STAFF" },
  { at: 60, status: "BOOKED", services: [{ code: "seasonal_own" }, { code: "rim_repair", qty: 1 }] },
  { at: 90, status: "BOOKED", services: [{ code: "seasonal_rims" }] },
  { at: 120, status: "BOOKED", services: [{ code: "other" }] },
];

const STATUS_EVENTS: Record<TicketStatus, string[]> = {
  BOOKED: ["TICKET_CREATED"],
  ARRIVED: ["TICKET_CREATED", "ARRIVED"],
  CALLED: ["TICKET_CREATED", "ARRIVED", "CALLED"],
  IN_SERVICE: ["TICKET_CREATED", "ARRIVED", "CALLED", "STARTED"],
  DONE: ["TICKET_CREATED", "ARRIVED", "CALLED", "STARTED", "DONE"],
  CANCELLED: ["TICKET_CREATED", "CANCELLED"],
  NO_SHOW: ["TICKET_CREATED", "NO_SHOW"],
};

// ───────────────────────── Seed ─────────────────────────

async function wipe() {
  // Порядок важен из-за внешних ключей.
  await db.event.deleteMany();
  await db.pushSubscription.deleteMany();
  await db.ticketItem.deleteMany();
  await db.ticket.deleteMany();
  await db.dayCounter.deleteMany();
  await db.tireStorage.deleteMany();
  await db.shift.deleteMany();
  await db.staff.deleteMany();
  await db.vehicle.deleteMany();
  await db.client.deleteMany();
  await db.priceRule.deleteMany();
  await db.service.deleteMany();
  await db.post.deleteMany();
  await db.point.deleteMany();
  await db.organization.deleteMany();
}

async function seedPoint(def: PointDef, now: Date) {
  const org = await db.organization.create({ data: { name: def.orgName, plan: def.posts.length > 3 ? "BUSINESS" : "START" } });
  const point = await db.point.create({
    data: {
      orgId: org.id,
      slug: def.slug,
      name: def.name,
      nameKk: def.nameKk,
      city: def.city,
      address: def.address,
      addressKk: def.addressKk,
      lat: def.lat,
      lng: def.lng,
      phone: def.phone,
      whatsapp: def.whatsapp,
      telegram: def.telegram,
      twoGisUrl: `https://2gis.kz/geo/${def.lng},${def.lat}`,
      brandColor: def.brandColor,
      accentColor: def.accentColor,
      workingHours: def.hours,
    },
  });

  const pin = await hashSecret("1111");
  const posts = [];
  for (const p of def.posts) {
    posts.push(await db.post.create({ data: { pointId: point.id, number: p.number, name: p.name, acceptsOnline: p.acceptsOnline, pinHash: pin } }));
  }

  // Услуги и прайс
  const serviceIds = new Map<string, string>();
  const serviceDefs: ServiceDef[] = [];
  for (const [i, s] of SERVICES.entries()) {
    const created = await db.service.create({ data: { pointId: point.id, ...s, sort: i } });
    serviceIds.set(s.code, created.id);
    serviceDefs.push({ id: created.id, unit: s.unit, baseMinutes: s.baseMinutes, defaultQty: s.defaultQty });
  }
  const rules: PriceRuleDef[] = buildRules(def.priceK).map((r) => ({
    serviceId: serviceIds.get(r.code)!,
    vehicleType: r.vehicleType ?? null,
    radiusFrom: r.radiusFrom ?? null,
    radiusTo: r.radiusTo ?? null,
    price: r.price,
    minutes: r.minutes ?? null,
  }));
  await db.priceRule.createMany({ data: rules.map((r) => ({ ...r, serviceId: r.serviceId })) });

  // Персонал: пароль владельца/админа demo1234, PIN мастера 1111
  const password = await hashSecret("demo1234");
  for (const s of def.staff) {
    await db.staff.create({
      data: {
        orgId: org.id,
        pointId: point.id,
        name: s.name,
        phone: s.phone,
        role: s.role,
        passwordHash: s.role === "MASTER" ? null : password,
        pinHash: s.role === "MASTER" ? pin : null,
      },
    });
  }

  // Клиенты и машины
  const vehicles = [];
  for (const car of CARS) {
    const client = car.phone
      ? await db.client.create({ data: { orgId: org.id, phone: car.phone, name: car.name } })
      : null;
    const plate = parsePlate(`${car.plate} ${def.plateRegion}`);
    if (!plate.ok) throw new Error(`Некорректный номер в демо-данных: ${car.plate}`);
    vehicles.push(
      await db.vehicle.create({
        data: {
          orgId: org.id,
          clientId: client?.id,
          plate: plate.canonical,
          plateDisplay: plate.display,
          make: car.make,
          vehicleType: car.type,
          radius: car.radius,
        },
      }),
    );
  }

  // День: записи вокруг текущего времени (кратно 15 минутам)
  const base = new Date(Math.floor(now.getTime() / (15 * 60000)) * 15 * 60000);
  const plan = [...DAY_PLAN].sort((a, b) => a.at - b.at);
  const numbers = new Map<string, number>();

  for (const [i, slot] of plan.entries()) {
    const vehicle = vehicles[i % vehicles.length];
    const scheduledAt = addMinutes(base, slot.at);
    const serviceDay = serviceDayKey(scheduledAt, point.timezone, point.numberResetTime);
    const number = (numbers.get(serviceDay) ?? 0) + 1;
    numbers.set(serviceDay, number);

    const q = quote(
      serviceDefs,
      rules,
      slot.services.map((s) => ({ serviceId: serviceIds.get(s.code)!, qty: s.qty })),
      vehicle.vehicleType,
      vehicle.radius,
    );
    const post = slot.post ? posts.find((p) => p.number === slot.post) : undefined;
    const startedAt =
      slot.status === "DONE" ? addMinutes(scheduledAt, 3) : slot.startedAgo != null ? addMinutes(now, -slot.startedAgo) : null;
    const calledAt =
      startedAt ? addMinutes(startedAt, -3) : slot.calledAgo != null ? addMinutes(now, -slot.calledAgo) : null;
    const arrivedAt = ["ARRIVED", "CALLED", "IN_SERVICE", "DONE"].includes(slot.status)
      ? addMinutes(scheduledAt, -7)
      : null;
    const finishedAt = slot.status === "DONE" && startedAt ? addMinutes(startedAt, slot.actual ?? q.minutes) : null;
    const owner = await db.vehicle.findUnique({ where: { id: vehicle.id }, include: { client: true } });

    const ticket = await db.ticket.create({
      data: {
        pointId: point.id,
        serviceDay,
        number,
        token: newTicketToken(),
        source: slot.source ?? "ONLINE",
        status: slot.status,
        scheduledAt,
        sortAt: scheduledAt,
        plannedMinutes: q.minutes,
        vehicleId: vehicle.id,
        clientId: owner?.clientId,
        plate: vehicle.plate,
        plateDisplay: vehicle.plateDisplay,
        make: vehicle.make,
        vehicleType: vehicle.vehicleType,
        radius: vehicle.radius,
        phone: owner?.client?.phone,
        note: slot.services.some((s) => s.code === "other") ? "Стучит колесо спереди справа, посмотрите пожалуйста" : null,
        postId: post?.id,
        estimatedTotal: q.total,
        totalAmount: slot.status === "DONE" ? q.total : null,
        createdAt: addMinutes(scheduledAt, -24 * 60 + i * 37),
        arrivedAt,
        calledAt,
        startedAt,
        finishedAt,
        closedAt: slot.status === "NO_SHOW" ? addMinutes(scheduledAt, point.lateMinutes) : null,
        callCount: calledAt ? 1 : 0,
        rating: slot.rating,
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

    await db.event.createMany({
      data: STATUS_EVENTS[slot.status].map((type) => ({
        pointId: point.id,
        ticketId: ticket.id,
        postId: post?.id,
        actor: type === "TICKET_CREATED" ? (slot.source === "STAFF" ? "STAFF" : "CLIENT") : type === "NO_SHOW" ? "SYSTEM" : "STAFF",
        type,
        createdAt:
          type === "ARRIVED" ? arrivedAt! : type === "CALLED" ? calledAt! : type === "STARTED" ? startedAt! : type === "DONE" ? finishedAt! : ticket.createdAt,
      })),
    });
  }

  for (const [serviceDay, last] of numbers) {
    await db.dayCounter.create({ data: { pointId: point.id, serviceDay, last } });
  }
  await db.point.update({ where: { id: point.id }, data: { queueVersion: 1 } });

  // Хранение шин
  const storageClients = await db.vehicle.findMany({ where: { orgId: org.id, clientId: { not: null } }, take: 5 });
  for (const [i, v] of storageClients.entries()) {
    await db.tireStorage.create({
      data: {
        pointId: point.id,
        clientId: v.clientId!,
        vehicleId: v.id,
        slot: `${"ABC"[i % 3]}-${String(10 + i * 3).padStart(2, "0")}`,
        season: "SUMMER",
        qty: 4,
        radius: v.radius,
        brand: ["Michelin Primacy 4", "Nokian Hakka Green 3", "Bridgestone Turanza", "Kumho Ecsta", "Hankook Ventus Prime"][i],
        withRims: i % 2 === 0,
        price: v.radius && v.radius >= 18 ? 25000 : 20000,
        receivedAt: addMinutes(now, -(20 + i * 5) * 24 * 60),
        dueAt: new Date(`${now.getUTCFullYear() + 1}-04-01T04:00:00Z`),
      },
    });
  }

  return { point, tickets: plan.length };
}

async function main() {
  const now = new Date();
  await wipe();
  for (const def of POINTS) {
    const { point, tickets } = await seedPoint(def, now);
    console.log(`✔ ${point.name} (/q/${point.slug}) — ${def.posts.length} поста, ${tickets} записей`);
  }
  console.log("\nВход владельца: +7 701 000 00 01 / demo1234 · PIN мастера: 1111");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
