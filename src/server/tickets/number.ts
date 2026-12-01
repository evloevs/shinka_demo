import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Следующий номер талона в рабочих сутках точки (1, 2, 3…).
 * Вызывать внутри транзакции: upsert + increment атомарны и в SQLite, и в PostgreSQL.
 */
export async function nextTicketNumber(
  tx: Prisma.TransactionClient,
  pointId: string,
  serviceDay: string,
): Promise<number> {
  const counter = await tx.dayCounter.upsert({
    where: { pointId_serviceDay: { pointId, serviceDay } },
    create: { pointId, serviceDay, last: 1 },
    update: { last: { increment: 1 } },
  });
  return counter.last;
}

/** Секрет ссылки «Мой талон»: короткий, но не угадываемый. */
export function newTicketToken(): string {
  return randomBytes(12).toString("base64url");
}
