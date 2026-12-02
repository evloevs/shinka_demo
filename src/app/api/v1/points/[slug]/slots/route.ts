import { NextResponse } from "next/server";
import { getStaffSession } from "@/server/auth/session";
import { handleError } from "@/server/http/respond";
import { getPointBySlug } from "@/server/points/public";
import { getDaySlots } from "@/server/queue/availability";
import { TicketError } from "@/server/tickets/errors";

/** GET ?date=2026-12-02&minutes=40 → свободное время на день. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/points/[slug]/slots">) {
  try {
    const { slug } = await ctx.params;
    const url = new URL(req.url);
    const date = url.searchParams.get("date") ?? "";
    const minutes = Number(url.searchParams.get("minutes"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(minutes) || minutes < 5 || minutes > 600) {
      throw new TicketError("BAD_INPUT");
    }
    const point = await getPointBySlug(slug);
    if (!point) throw new TicketError("NOT_FOUND", {}, 404);
    const session = await getStaffSession();
    const channel = session?.pointId === point.id && url.searchParams.get("channel") === "STAFF" ? "STAFF" : "ONLINE";
    const day = await getDaySlots(point, date, Math.round(minutes), channel);
    return NextResponse.json({
      date: day.date,
      closed: day.closed,
      slots: day.slots.map((s) => ({ start: s.start.toISOString(), hm: s.hm, available: s.available, free: s.free })),
    });
  } catch (e) {
    return handleError(e);
  }
}
