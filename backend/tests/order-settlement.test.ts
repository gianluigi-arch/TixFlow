import { OrderStatus, PrismaClient, TicketStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reconcileOrderFromProvider } from '../src/services/orderSettlement';

function createMockDb(lockedOrder: {
  id: string;
  order_code: string;
  user_id: string;
  tier_id: string;
  seat_number: string | null;
  quantity: number;
  total_amount: number;
  status: OrderStatus;
  expires_at: Date;
}) {
  const createdTickets: Array<{ id: string; orderId: string; seatNumber: string | null }> = [];
  const db = {
    order: {
      findUnique: vi.fn().mockResolvedValue({
        id: lockedOrder.id,
        status: lockedOrder.status,
        tickets: [],
      }),
      update: vi.fn().mockImplementation(async ({ data }) => ({
        id: lockedOrder.id,
        orderCode: lockedOrder.order_code,
        ...data,
        tickets: createdTickets,
      })),
    },
    ticketTier: {
      findUnique: vi.fn().mockResolvedValue({
        id: lockedOrder.tier_id,
        price: 250000,
        totalQuota: 100,
        event: {
          title: 'Tulus — Tur Manusia Lokal',
          location: 'Bandung',
          ticketTiers: [{ id: lockedOrder.tier_id, price: 250000, totalQuota: 100 }],
        },
      }),
    },
    ticket: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(async ({ data }) => {
        const t = {
          id: `tix-${createdTickets.length + 1}`,
          ticketCode: `code-${createdTickets.length + 1}`,
          orderId: data.orderId,
          seatNumber: data.seatNumber,
          status: TicketStatus.VALID,
        };
        createdTickets.push(t);
        return t;
      }),
    },
    $queryRaw: vi.fn().mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('SELECT tier_id FROM orders')) return [{ tier_id: lockedOrder.tier_id }];
      if (sql.includes('FROM orders')) return [lockedOrder];
      return [{ id: lockedOrder.tier_id }];
    }),
    $executeRaw: vi.fn().mockResolvedValue(1),
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => Promise<unknown>) => fn(db));
  return { db, createdTickets };
}

const baseOrder = {
  id: '11111111-1111-4111-8111-111111111111',
  order_code: 'TXF-ABCD1234',
  user_id: '22222222-2222-4222-8222-222222222222',
  tier_id: '33333333-3333-4333-8333-333333333333',
  seat_number: null,
  quantity: 2,
  total_amount: 513000,
  status: OrderStatus.PENDING_PAYMENT,
  expires_at: new Date(Date.now() + 300_000),
};

describe('reconcileOrderFromProvider (single atomic settlement engine)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('settles PENDING_PAYMENT on settlement and issues quantity tickets linked via orderId', async () => {
    const { db, createdTickets } = createMockDb(baseOrder);

    const res = await reconcileOrderFromProvider(db as unknown as PrismaClient, {
      orderCode: 'TXF-ABCD1234',
      transactionId: 'mid-tx-100',
      transactionStatus: 'settlement',
      paymentType: 'qris',
      paymentRef: 'mid-tx-100',
      grossAmountRaw: '513000.00',
      currency: 'IDR',
      source: 'webhook',
    });

    expect(res.outcome).toBe('paid');
    expect(createdTickets).toHaveLength(2);
    expect(createdTickets.every((t) => t.orderId === baseOrder.id)).toBe(true);
    expect(db.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: baseOrder.id },
        data: expect.objectContaining({
          status: OrderStatus.PAID,
          ticketId: 'tix-1',
          paymentMethod: 'QRIS',
          providerTransactionId: 'mid-tx-100',
          providerStatus: 'settlement',
        }),
      }),
    );
  });

  it('still issues tickets when SETTLED arrives for a still-held PENDING_PAYMENT order past expiresAt', async () => {
    const { db, createdTickets } = createMockDb({
      ...baseOrder,
      expires_at: new Date(Date.now() - 60_000),
    });

    const res = await reconcileOrderFromProvider(db as unknown as PrismaClient, {
      orderCode: 'TXF-ABCD1234',
      transactionId: 'mid-tx-101',
      transactionStatus: 'capture',
      fraudStatus: 'accept',
      paymentType: 'credit_card',
      grossAmountRaw: '513000.00',
      currency: 'IDR',
      source: 'sync',
    });

    expect(res.outcome).toBe('paid');
    expect(createdTickets).toHaveLength(2);
  });

  it('is idempotent when order is already PAID (creates zero duplicate tickets)', async () => {
    const { db } = createMockDb({ ...baseOrder, status: OrderStatus.PAID });

    const res = await reconcileOrderFromProvider(db as unknown as PrismaClient, {
      orderCode: 'TXF-ABCD1234',
      transactionId: 'mid-tx-100',
      transactionStatus: 'settlement',
      grossAmountRaw: '513000.00',
      currency: 'IDR',
      source: 'webhook',
    });

    expect(res.outcome).toBe('already_paid');
    expect(db.ticket.create).not.toHaveBeenCalled();
    expect(db.order.update).not.toHaveBeenCalled();
  });

  it('keeps PENDING_PAYMENT without releasing quota on pending, capture+challenge, and deny', async () => {
    for (const sample of [
      { transactionStatus: 'pending', fraudStatus: undefined },
      { transactionStatus: 'capture', fraudStatus: 'challenge' },
      { transactionStatus: 'deny', fraudStatus: 'deny' },
    ]) {
      const { db } = createMockDb(baseOrder);
      const res = await reconcileOrderFromProvider(db as unknown as PrismaClient, {
        orderCode: 'TXF-ABCD1234',
        transactionId: `mid-${sample.transactionStatus}`,
        transactionStatus: sample.transactionStatus,
        fraudStatus: sample.fraudStatus,
        grossAmountRaw: '513000.00',
        currency: 'IDR',
        source: 'webhook',
      });

      expect(res.outcome).toBe('pending');
      expect(db.ticket.create).not.toHaveBeenCalled();
      expect(db.$executeRaw).not.toHaveBeenCalled();
    }
  });

  it('restores quota once on expire and cancel, and ignores repeats on terminal orders', async () => {
    const { db } = createMockDb(baseOrder);
    const expired = await reconcileOrderFromProvider(db as unknown as PrismaClient, {
      orderCode: 'TXF-ABCD1234',
      transactionId: 'mid-exp',
      transactionStatus: 'expire',
      grossAmountRaw: '513000.00',
      currency: 'IDR',
      source: 'webhook',
    });
    expect(expired.outcome).toBe('released');
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);

    const { db: dbAlreadyExpired } = createMockDb({ ...baseOrder, status: OrderStatus.EXPIRED });
    const repeated = await reconcileOrderFromProvider(dbAlreadyExpired as unknown as PrismaClient, {
      orderCode: 'TXF-ABCD1234',
      transactionId: 'mid-exp',
      transactionStatus: 'expire',
      grossAmountRaw: '513000.00',
      currency: 'IDR',
      source: 'webhook',
    });
    expect(repeated.outcome).toBe('ignored');
    expect(dbAlreadyExpired.$executeRaw).not.toHaveBeenCalled();
  });

  it('flags late settlement on already EXPIRED or CANCELLED order without overselling', async () => {
    const { db } = createMockDb({ ...baseOrder, status: OrderStatus.EXPIRED });

    const res = await reconcileOrderFromProvider(db as unknown as PrismaClient, {
      orderCode: 'TXF-ABCD1234',
      transactionId: 'mid-late-1',
      transactionStatus: 'settlement',
      grossAmountRaw: '513000.00',
      currency: 'IDR',
      source: 'webhook',
    });

    expect(res.outcome).toBe('late_settlement_flagged');
    expect(db.ticket.create).not.toHaveBeenCalled();
    expect(db.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reconciliationNote: expect.stringContaining('Late Midtrans settlement'),
        }),
      }),
    );
  });

  it('rejects gross_amount mismatch and non-IDR currency without mutating state', async () => {
    const { db } = createMockDb(baseOrder);

    await expect(
      reconcileOrderFromProvider(db as unknown as PrismaClient, {
        orderCode: 'TXF-ABCD1234',
        transactionStatus: 'settlement',
        grossAmountRaw: '500000.00',
        currency: 'IDR',
        source: 'webhook',
      }),
    ).rejects.toThrow(/nominal|jumlah/i);

    await expect(
      reconcileOrderFromProvider(db as unknown as PrismaClient, {
        orderCode: 'TXF-ABCD1234',
        transactionStatus: 'settlement',
        grossAmountRaw: '513000.00',
        currency: 'USD',
        source: 'webhook',
      }),
    ).rejects.toThrow(/mata uang|IDR/i);

    expect(db.ticket.create).not.toHaveBeenCalled();
    expect(db.order.update).not.toHaveBeenCalled();
  });
});
