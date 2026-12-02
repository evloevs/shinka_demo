import { getStaffSession, type StaffSession } from "./session";
import { TicketError } from "@/server/tickets/errors";

export async function requireStaff(): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session) throw new TicketError("UNAUTHORIZED", {}, 401);
  return session;
}
