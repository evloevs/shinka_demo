import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { bus } from "./bus";

export interface MutationResult<T> {
  value: T;
  version: number;
}

/**
 * Любое изменение очереди точки проходит здесь: транзакция + рост queueVersion
 * + публикация в шину после фиксации. Так все экраны узнают об изменении
 * ровно один раз и только после того, как данные реально записаны.
 */
export async function mutatePoint<T>(
  pointId: string,
  reason: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ticketIds?: (value: T) => string[],
): Promise<MutationResult<T>> {
  const { value, version } = await db.$transaction(async (tx) => {
    const value = await fn(tx);
    const point = await tx.point.update({
      where: { id: pointId },
      data: { queueVersion: { increment: 1 } },
      select: { queueVersion: true },
    });
    return { value, version: point.queueVersion };
  });
  bus.publish({ pointId, version, reason, ticketIds: ticketIds?.(value) });
  return { value, version };
}
