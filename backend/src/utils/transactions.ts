import { AppError } from './appError';
import { Prisma, PrismaClient } from '@prisma/client';

/** Only retry rolled-back database conflicts; callbacks must have no external side effects. */
export async function transactionWithRetry<T>(db: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await db.$transaction(work, { maxWait: 10000, timeout: 15000 }); }
    catch (err) {
      const conflict = err instanceof Prisma.PrismaClientKnownRequestError &&
        (err.code === 'P2034' || (err.code === 'P2010' && ['40P01', '40001'].includes(String(err.meta?.code))));
      if (!conflict) throw err;
      if (attempt >= 2) throw new AppError(503, 'Transaksi sedang sibuk. Coba kembali dengan Idempotency-Key yang sama.');
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1) + Math.random() * 30));
    }
  }
}

/** Universal write order: event -> tier -> order -> ticket. */
export async function lockTierInventory(tx: Prisma.TransactionClient, tierId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM events WHERE id =
    (SELECT event_id FROM ticket_tiers WHERE id = ${tierId}::uuid) FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM ticket_tiers WHERE id = ${tierId}::uuid FOR UPDATE`;
}

export async function lockOrderInventory(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  // This lookup takes no row lock. Order tier IDs are immutable through the API.
  const rows = await tx.$queryRaw<{ tier_id: string }[]>`SELECT tier_id FROM orders WHERE id = ${orderId}::uuid`;
  if (rows[0]) await lockTierInventory(tx, rows[0].tier_id);
}
