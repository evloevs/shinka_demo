import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { TicketError } from "@/server/tickets/errors";

/** Единый формат ошибок API: { error: { code, details } }. */
export function handleError(e: unknown) {
  if (e instanceof TicketError) {
    return NextResponse.json({ error: { code: e.code, details: e.details } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json({ error: { code: "BAD_INPUT", details: { issues: e.issues } } }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL", details: {} } }, { status: 500 });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new TicketError("BAD_INPUT");
  }
}
