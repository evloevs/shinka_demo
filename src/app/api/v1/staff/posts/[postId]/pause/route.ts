import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/server/auth/staff-guard";
import { handleError, readJson } from "@/server/http/respond";
import { setPostPause } from "@/server/tickets/staff-service";

const schema = z.object({
  pause: z.object({ minutes: z.number().int().min(1).max(480).nullable(), reason: z.string().max(100).optional() }).nullable(),
});

export async function POST(req: Request, ctx: RouteContext<"/api/v1/staff/posts/[postId]/pause">) {
  try {
    const session = await requireStaff();
    const { postId } = await ctx.params;
    const { pause } = schema.parse(await readJson(req));
    await setPostPause(postId, pause, { pointId: session.pointId, staffId: session.staffId });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
