import { NextResponse } from "next/server";
import { requireStaff } from "@/server/auth/staff-guard";
import { handleError, readJson } from "@/server/http/respond";
import { applyStaffAction, staffActionSchema } from "@/server/tickets/staff-service";

export async function POST(req: Request, ctx: RouteContext<"/api/v1/staff/tickets/[ticketId]/actions">) {
  try {
    const session = await requireStaff();
    const { ticketId } = await ctx.params;
    const input = staffActionSchema.parse(await readJson(req));
    await applyStaffAction(ticketId, input, { pointId: session.pointId, staffId: session.staffId });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
