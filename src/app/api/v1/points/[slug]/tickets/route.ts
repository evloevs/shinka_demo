import { NextResponse } from "next/server";
import { ensureDeviceId } from "@/server/auth/device";
import { handleError, readJson } from "@/server/http/respond";
import { createTicket, createTicketSchema } from "@/server/tickets/client-service";

/** Онлайн-запись клиента. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/points/[slug]/tickets">) {
  try {
    const { slug } = await ctx.params;
    const input = createTicketSchema.parse(await readJson(req));
    const deviceId = await ensureDeviceId();
    const result = await createTicket(slug, input, { deviceId, channel: "ONLINE" });
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
