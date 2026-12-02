import { NextResponse } from "next/server";
import { handleError } from "@/server/http/respond";
import { getTicketView } from "@/server/tickets/client-service";

export async function GET(_req: Request, ctx: RouteContext<"/api/v1/tickets/[token]">) {
  try {
    const { token } = await ctx.params;
    const view = await getTicketView(token);
    if (!view) return NextResponse.json({ error: { code: "NOT_FOUND", details: {} } }, { status: 404 });
    return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return handleError(e);
  }
}
