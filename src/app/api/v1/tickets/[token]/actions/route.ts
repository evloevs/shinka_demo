import { NextResponse } from "next/server";
import { handleError, readJson } from "@/server/http/respond";
import { applyClientAction, clientActionSchema, getTicketView } from "@/server/tickets/client-service";

/** Действия клиента: «я на месте», «пропустить вперёд», «я отъехал», «отменить», оценка. */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/tickets/[token]/actions">) {
  try {
    const { token } = await ctx.params;
    const input = clientActionSchema.parse(await readJson(req));
    await applyClientAction(token, input);
    return NextResponse.json(await getTicketView(token));
  } catch (e) {
    return handleError(e);
  }
}
