import { describe, expect, it, vi } from 'vitest';
import { Prisma, PrismaClient } from '@prisma/client';
import { transactionWithRetry } from '../src/utils/transactions';
const conflict = () => new Prisma.PrismaClientKnownRequestError('conflict', { code: 'P2034', clientVersion: 'test' });
describe('Bounded database retries', () => {
  it('retries rolled-back conflicts and returns committed result', async () => {
    const run = vi.fn().mockRejectedValueOnce(conflict()).mockResolvedValue('committed');
    expect(await transactionWithRetry({ $transaction: run } as unknown as PrismaClient, vi.fn())).toBe('committed');
    expect(run).toHaveBeenCalledTimes(2);
  });
  it.each(['40P01', '40001'])('retries raw SQL conflict %s', async (code) => {
    const error = new Prisma.PrismaClientKnownRequestError('SQL conflict', { code: 'P2010', clientVersion: 'test', meta: { code } });
    const run = vi.fn().mockRejectedValueOnce(error).mockResolvedValue('committed');
    expect(await transactionWithRetry({ $transaction: run } as unknown as PrismaClient, vi.fn())).toBe('committed');
    expect(run).toHaveBeenCalledTimes(2);
  });
  it('stops after three attempts with retryable service error', async () => {
    const run = vi.fn().mockRejectedValue(conflict());
    await expect(transactionWithRetry({ $transaction: run } as unknown as PrismaClient, vi.fn())).rejects.toMatchObject({ statusCode: 503 });
    expect(run).toHaveBeenCalledTimes(3);
  });
  it('never retries an arbitrary error or unique violation', async () => {
    for (const error of [new Error('failure'), new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' })]) {
      const run = vi.fn().mockRejectedValue(error);
      await expect(transactionWithRetry({ $transaction: run } as unknown as PrismaClient, vi.fn())).rejects.toBe(error);
      expect(run).toHaveBeenCalledTimes(1);
    }
  });
});
