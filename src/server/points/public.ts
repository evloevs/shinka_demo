import type { PriceRuleDef, ServiceDef } from "@/core";
import type { Point } from "@/generated/prisma/client";
import { db } from "@/server/db";

export async function getPointBySlug(slug: string) {
  return db.point.findUnique({
    where: { slug },
    include: { posts: { orderBy: { number: "asc" } } },
  });
}

/** Публичные данные точки — то, что можно отдавать клиенту в браузер. */
export function toPublicPoint(p: Point) {
  return {
    slug: p.slug,
    name: p.name,
    nameKk: p.nameKk,
    city: p.city,
    address: p.address,
    addressKk: p.addressKk,
    phone: p.phone,
    whatsapp: p.whatsapp,
    telegram: p.telegram,
    twoGisUrl: p.twoGisUrl,
    logoUrl: p.logoUrl,
    brandColor: p.brandColor,
    accentColor: p.accentColor,
    timezone: p.timezone,
    mode: p.mode,
    closedMessage: p.closedMessage,
    skipAheadMax: p.skipAheadMax,
    noShowMinutes: p.noShowMinutes,
    bookingDaysAhead: p.bookingDaysAhead,
  };
}
export type PublicPoint = ReturnType<typeof toPublicPoint>;

export interface CatalogService extends ServiceDef {
  code: string;
  nameRu: string;
  nameKk: string;
  descRu: string | null;
  descKk: string | null;
}

/** Услуги и прайс точки: прайс публичный, клиент считает цену мгновенно у себя. */
export async function getCatalog(pointId: string): Promise<{ services: CatalogService[]; rules: PriceRuleDef[] }> {
  const services = await db.service.findMany({
    where: { pointId, active: true },
    orderBy: { sort: "asc" },
    include: { rules: true },
  });
  return {
    services: services.map((s) => ({
      id: s.id,
      code: s.code,
      nameRu: s.nameRu,
      nameKk: s.nameKk,
      descRu: s.descRu,
      descKk: s.descKk,
      unit: s.unit,
      defaultQty: s.defaultQty,
      baseMinutes: s.baseMinutes,
    })),
    rules: services.flatMap((s) =>
      s.rules.map((r) => ({
        serviceId: r.serviceId,
        vehicleType: r.vehicleType,
        radiusFrom: r.radiusFrom,
        radiusTo: r.radiusTo,
        price: r.price,
        minutes: r.minutes,
        priority: r.priority,
      })),
    ),
  };
}
