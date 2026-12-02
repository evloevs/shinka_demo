import { NextResponse } from "next/server";
import { requireStaff } from "@/server/auth/staff-guard";
import { handleError } from "@/server/http/respond";
import { callNext } from "@/server/tickets/staff-service";

export async function POST(_req: Request, ctx: RouteContext<"/api/v1/staff/posts/[postId]/call-next">) {
  try {
    const session = await requireStaff();
    const { postId } = await ctx.params;
    const result = await callNext(postId, { pointId: session.pointId, staffId: session.staffId });
    return NextResponse.json(result);
  } catch (e) {
    return handleError(e);
  }
}
