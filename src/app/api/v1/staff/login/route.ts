import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySecret } from "@/server/auth/hash";
import { createStaffSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { handleError, readJson } from "@/server/http/respond";
import { TicketError } from "@/server/tickets/errors";

const schema = z.object({
  slug: z.string(),
  pin: z.string().regex(/^\d{4,6}$/),
  postNumber: z.number().int().min(1).optional(),
});

/** Вход мастера по PIN (PIN поста или личный PIN мастера точки). */
export async function POST(req: Request) {
  try {
    const { slug, pin, postNumber } = schema.parse(await readJson(req));
    const point = await db.point.findUnique({
      where: { slug },
      include: { posts: true, staff: { where: { active: true, role: "MASTER" } } },
    });
    if (!point) throw new TicketError("NOT_FOUND", {}, 404);

    const post = postNumber ? point.posts.find((p) => p.number === postNumber) : undefined;
    let ok = post ? await verifySecret(pin, post.pinHash) : false;
    let staffId: string | null = null;
    if (!ok) {
      for (const s of point.staff) {
        if (await verifySecret(pin, s.pinHash)) {
          ok = true;
          staffId = s.id;
          break;
        }
      }
    }
    if (!ok) throw new TicketError("UNAUTHORIZED", {}, 401);

    await createStaffSession({ pointId: point.id, slug, role: "MASTER", staffId, postId: post?.id ?? null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
