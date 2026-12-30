import { Prisma, PrismaClient } from '@prisma/client';
import { lockTierInventory, transactionWithRetry } from './transactions';

/** Grace buffer for Snap-initiated orders so Render cold starts & webhook delivery aren't swept prematurely. */
const SNAP_EXPIRY_GRACE_MS = 90 * 1000;

/** Caller must hold event and tier locks before invoking this in a transaction. */
export async function expireLockedTier(
  tx: Prisma.TransactionClient,
  tierId: string,
  options?: { bypassSnapGrace?: boolean },
): Promise<number> {
  if (options?.bypassSnapGrace) {
    return tx.$executeRaw`
      WITH expired AS (
        UPDATE orders SET status = 'EXPIRED'
        WHERE status = 'PENDING_PAYMENT' AND expires_at <= clock_timestamp()
          AND tier_id = ${tierId}::uuid
        RETURNING quantity
      )
      UPDATE ticket_tiers SET remaining_quota = remaining_quota +
        COALESCE((SELECT SUM(quantity)::int FROM expired), 0)
      WHERE id = ${tierId}::uuid
    `;
  }

  return tx.$executeRaw`
    WITH expired AS (
      UPDATE orders SET status = 'EXPIRED'
      WHERE status = 'PENDING_PAYMENT'
        AND tier_id = ${tierId}::uuid
        AND (
          (snap_token IS NULL AND expires_at <= clock_timestamp())
          OR (snap_token IS NOT NULL AND expires_at + INTERVAL '90 seconds' <= clock_timestamp())
        )
      RETURNING quantity
    )
    UPDATE ticket_tiers SET remaining_quota = remaining_quota +
      COALESCE((SELECT SUM(quantity)::int FROM expired), 0)
    WHERE id = ${tierId}::uuid
  `;
}

/** Each tier is swept in its own transaction; never lock orders ahead of inventory. */
export async function releaseExpiredOrders(db: PrismaClient): Promise<void> {
  const now = new Date();
  const snapCutoff = new Date(now.getTime() - SNAP_EXPIRY_GRACE_MS);
  const tiers = await db.order.findMany({
    where: {
      status: 'PENDING_PAYMENT',
      OR: [
        { snapToken: null, expiresAt: { lte: now } },
        { snapToken: { not: null }, expiresAt: { lte: snapCutoff } },
      ],
    },
    select: { tierId: true },
    distinct: ['tierId'],
  });
  for (const { tierId } of tiers) {
    await transactionWithRetry(db, async (tx) => {
      await lockTierInventory(tx, tierId);
      await expireLockedTier(tx, tierId);
    });
  }
}
