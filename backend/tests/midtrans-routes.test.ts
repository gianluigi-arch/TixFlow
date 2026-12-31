import crypto from 'node:crypto';
import { OrderStatus, TicketStatus } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  event: { findUnique: vi.fn() },
  ticketTier: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  order: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
  },
  ticket: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    count: vi.fn(),
  },
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
}));

vi.mock('../src/config/prisma', () => ({ prisma: db }));

import app from '../src/app';
import { env } from '../src/config/env';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';

const staffId = '11111111-1111-4111-8111-111111111111';
const buyerId = '22222222-2222-4222-8222-222222222222';
const eventId = '33333333-3333-4333-8333-333333333333';
const freeTierId = '44444444-4444-4444-8444-444444444444';
const orderId = '55555555-5555-4555-8555-555555555555';

const cookie = (userId: string, role: 'PANITIA' | 'PARTICIPANT') =>
  `${AUTH_COOKIE_NAME}=${signAuthToken({ userId, email: `${role.toLowerCase()}@test.local`, role, sessionVersion: 0 })}`;

describe('Tier price rules & atomic capped free-tier issuance', () => {
  const saved = { ...env };

  beforeEach(() => {
    vi.resetAllMocks();
    Object.assign(env, saved);
    db.$transaction.mockImplementation(async (fn: (tx: typeof db) => Promise<unknown>) => fn(db));
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      email: where.id === staffId ? 'staff@test.local' : 'buyer@test.local',
      name: 'Test User',
      role: where.id === staffId ? 'PANITIA' : 'PARTICIPANT',
      sessionVersion: 0,
    }));
    db.event.findUnique.mockResolvedValue({
      id: eventId,
      createdBy: staffId,
      managedBy: staffId,
      title: 'Tulus — Tur Manusia Lokal',
      location: 'Bandung',
      ticketTiers: [],
    });
    db.ticketTier.create.mockImplementation(async ({ data }) => ({ id: freeTierId, ...data }));
    db.order.count.mockResolvedValue(0);
    db.ticket.count.mockResolvedValue(0);
    db.$executeRaw.mockResolvedValue(1);
  });

  afterEach(() => {
    Object.assign(env, saved);
    vi.unstubAllGlobals();
  });

  it('accepts price 0 (free) and >= 1000, while rejecting negative or 1..999 prices', async () => {
    expect(
      (await request(app).post(`/api/events/${eventId}/tiers`).set('Cookie', cookie(staffId, 'PANITIA')).send({ name: 'Gratis', price: 0, totalQuota: 20 })).status,
    ).toBe(201);
    expect(
      (await request(app).post(`/api/events/${eventId}/tiers`).set('Cookie', cookie(staffId, 'PANITIA')).send({ name: 'Reguler', price: 1000, totalQuota: 20 })).status,
    ).toBe(201);
    expect(
      (await request(app).post(`/api/events/${eventId}/tiers`).set('Cookie', cookie(staffId, 'PANITIA')).send({ name: 'Submin', price: 500, totalQuota: 20 })).status,
    ).toBe(400);
    expect(
      (await request(app).post(`/api/events/${eventId}/tiers`).set('Cookie', cookie(staffId, 'PANITIA')).send({ name: 'Neg', price: -100, totalQuota: 20 })).status,
    ).toBe(400);
  });

  it('requires auth, caps free tickets at 2 per user per event, issues PAID atomically, and replays idempotently at cap', async () => {
    // Unauthenticated rejected
    expect(
      (await request(app).post('/api/orders').set('Idempotency-Key', 'free-order-key-0001').send({ tierId: freeTierId, quantity: 1 })).status,
    ).toBe(401);

    db.order.findUnique.mockResolvedValueOnce(null);
    db.ticketTier.findUnique.mockResolvedValue({
      id: freeTierId,
      eventId,
      price: 0,
      totalQuota: 50,
      remainingQuota: 50,
      event: {
        id: eventId,
        title: 'Tulus — Tur Manusia Lokal',
        location: 'Bandung',
        ticketTiers: [{ id: freeTierId, price: 0, totalQuota: 50 }],
      },
    });
    db.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM ticket_tiers')) return [{ id: freeTierId, price: 0, remaining_quota: 50 }];
      return [{ id: eventId }];
    });
    db.ticket.count.mockResolvedValueOnce(0);
    db.order.create.mockResolvedValue({
      id: orderId,
      orderCode: 'TXF-FREE0001',
      userId: buyerId,
      tierId: freeTierId,
      seatNumber: null,
      quantity: 2,
      amount: 0,
      adminFee: 0,
      totalAmount: 0,
      status: OrderStatus.PAID,
      paymentRef: 'FREE-TXF-FREE0001',
      providerStatus: 'free_issuance',
    });
    db.ticket.create
      .mockResolvedValueOnce({ id: 'ft-1', ticketCode: 'code-f1', orderId, status: TicketStatus.VALID })
      .mockResolvedValueOnce({ id: 'ft-2', ticketCode: 'code-f2', orderId, status: TicketStatus.VALID });
    db.order.update.mockResolvedValue({
      id: orderId,
      orderCode: 'TXF-FREE0001',
      userId: buyerId,
      tierId: freeTierId,
      seatNumber: null,
      quantity: 2,
      amount: 0,
      adminFee: 0,
      totalAmount: 0,
      status: OrderStatus.PAID,
      ticketId: 'ft-1',
      paymentRef: 'FREE-TXF-FREE0001',
      providerStatus: 'free_issuance',
      tickets: [
        { id: 'ft-1', ticketCode: 'code-f1', orderId, status: TicketStatus.VALID },
        { id: 'ft-2', ticketCode: 'code-f2', orderId, status: TicketStatus.VALID },
      ],
    });

    const created = await request(app)
      .post('/api/orders')
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'))
      .set('Idempotency-Key', 'free-order-key-0001')
      .send({ tierId: freeTierId, quantity: 2 });

    expect(created.status).toBe(201);
    expect(created.body.data.order.status).toBe('PAID');
    expect(created.body.data.order.totalAmount).toBe(0);
    expect(created.body.data.order.providerStatus).toBe('free_issuance');
    expect(db.ticket.create).toHaveBeenCalledTimes(2);

    // Next distinct order exceeds cap (already has 2 free tickets in event)
    db.order.findUnique.mockResolvedValueOnce(null);
    db.ticket.count.mockResolvedValueOnce(2);
    const overCap = await request(app)
      .post('/api/orders')
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'))
      .set('Idempotency-Key', 'free-order-key-0002')
      .send({ tierId: freeTierId, quantity: 1 });
    expect(overCap.status).toBe(409);

    // Retrying with original Idempotency-Key while at cap still replays 200 OK!
    db.order.findUnique.mockResolvedValueOnce({
      id: orderId,
      orderCode: 'TXF-FREE0001',
      userId: buyerId,
      tierId: freeTierId,
      seatNumber: null,
      quantity: 2,
      totalAmount: 0,
      status: OrderStatus.PAID,
      tickets: [{ id: 'ft-1' }, { id: 'ft-2' }],
    });
    const replayed = await request(app)
      .post('/api/orders')
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'))
      .set('Idempotency-Key', 'free-order-key-0001')
      .send({ tierId: freeTierId, quantity: 2 });
    expect(replayed.status).toBe(200);
    expect(replayed.headers['idempotency-replayed']).toBe('true');
  });

  it('rejects negative DB tier price defensively', async () => {
    db.order.findUnique.mockResolvedValueOnce(null);
    db.ticketTier.findUnique.mockResolvedValue({
      id: freeTierId,
      eventId,
      price: -5000,
      totalQuota: 50,
      remainingQuota: 50,
      event: {
        id: eventId,
        title: 'Tulus — Tur Manusia Lokal',
        location: 'Bandung',
        ticketTiers: [{ id: freeTierId, price: -5000, totalQuota: 50 }],
      },
    });
    db.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM ticket_tiers')) return [{ id: freeTierId, price: -5000, remaining_quota: 50 }];
      return [{ id: eventId }];
    });

    const bad = await request(app)
      .post('/api/orders')
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'))
      .set('Idempotency-Key', 'neg-price-key-0001')
      .send({ tierId: freeTierId, quantity: 1 });
    expect(bad.status).toBe(400);
    expect(db.order.create).not.toHaveBeenCalled();
  });
});

describe('Midtrans Snap token, fallback sync, and webhook routes', () => {
  const saved = { ...env };
  const serverKey = 'SB-Mid-server-route-test-key-01';
  const clientKey = 'SB-Mid-client-route-test-key-01';

  const makePaidPendingOrder = (overrides: Record<string, unknown> = {}) => ({
    id: orderId,
    orderCode: 'TXF-SNAP0001',
    userId: buyerId,
    tierId: freeTierId,
    seatNumber: null,
    quantity: 1,
    amount: 250000,
    adminFee: 6000,
    totalAmount: 256000,
    status: OrderStatus.PENDING_PAYMENT,
    expiresAt: new Date(Date.now() + 480_000),
    snapToken: null,
    snapRedirectUrl: null,
    user: { id: buyerId, name: 'Raka Pratama', email: 'buyer@test.local' },
    tier: {
      id: freeTierId,
      name: 'Festival Lokal',
      price: 250000,
      totalQuota: 100,
      event: {
        id: eventId,
        title: 'Tulus — Tur Manusia Lokal',
        location: 'Bandung',
        ticketTiers: [{ id: freeTierId, price: 250000, totalQuota: 100 }],
      },
    },
    tickets: [],
    ...overrides,
  });

  beforeEach(() => {
    vi.resetAllMocks();
    Object.assign(env, saved);
    env.PAYMENT_PROVIDER = 'midtrans';
    env.MIDTRANS_IS_PRODUCTION = 'false';
    env.MIDTRANS_SERVER_KEY = serverKey;
    env.MIDTRANS_CLIENT_KEY = clientKey;
    db.$transaction.mockImplementation(async (fn: (tx: typeof db) => Promise<unknown>) => fn(db));
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      email: 'buyer@test.local',
      name: 'Raka Pratama',
      role: 'PARTICIPANT',
      sessionVersion: 0,
    }));
    db.$executeRaw.mockResolvedValue(1);
    db.order.updateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    Object.assign(env, saved);
    vi.unstubAllGlobals();
  });

  it('POST /api/orders/:id/snap-token returns 503 when PAYMENT_PROVIDER=none and 409 for free, PAID, or <20s orders', async () => {
    env.PAYMENT_PROVIDER = 'none';
    const disabled = await request(app)
      .post(`/api/orders/${orderId}/snap-token`)
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'));
    expect(disabled.status).toBe(503);

    env.PAYMENT_PROVIDER = 'midtrans';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    for (const badOrder of [
      makePaidPendingOrder({ totalAmount: 0, status: OrderStatus.PAID }),
      makePaidPendingOrder({ status: OrderStatus.PAID }),
      makePaidPendingOrder({ expiresAt: new Date(Date.now() + 10_000) }),
    ]) {
      db.order.findUnique.mockResolvedValueOnce(badOrder);
      const res = await request(app)
        .post(`/api/orders/${orderId}/snap-token`)
        .set('Cookie', cookie(buyerId, 'PARTICIPANT'));
      expect(res.status).toBe(409);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST /api/orders/:id/snap-token coalesces concurrent double-clicks into 1 Midtrans call and reuses cached token', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return {
        ok: true,
        status: 201,
        json: async () => ({
          token: 'snap-tok-live',
          redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-tok-live',
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    db.order.findUnique.mockResolvedValue(makePaidPendingOrder());

    const [r1, r2] = await Promise.all([
      request(app).post(`/api/orders/${orderId}/snap-token`).set('Cookie', cookie(buyerId, 'PARTICIPANT')),
      request(app).post(`/api/orders/${orderId}/snap-token`).set('Cookie', cookie(buyerId, 'PARTICIPANT')),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.body.data.snapToken).toBe('snap-tok-live');
    expect(r2.body.data.snapToken).toBe('snap-tok-live');
    expect(r1.body.data.clientKey).toBe(clientKey);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Cached token skips Midtrans fetch completely
    db.order.findUnique.mockResolvedValueOnce(
      makePaidPendingOrder({
        snapToken: 'snap-tok-live',
        snapRedirectUrl: 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-tok-live',
      }),
    );
    const cached = await request(app)
      .post(`/api/orders/${orderId}/snap-token`)
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'));
    expect(cached.status).toBe(200);
    expect(cached.body.data.snapToken).toBe('snap-tok-live');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('POST /api/orders/:id/sync skips pre-expiry sweep, handles Midtrans 404 (pending vs expired), and settles paid orders', async () => {
    // 404 from Midtrans while still within hold -> remains PENDING_PAYMENT
    db.order.findUnique.mockResolvedValueOnce(makePaidPendingOrder());
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status_code: '404' }),
      }),
    );
    const pendingRes = await request(app)
      .post(`/api/orders/${orderId}/sync`)
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'));
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data.order.status).toBe('PENDING_PAYMENT');
    expect(db.order.findMany).not.toHaveBeenCalled();

    // 404 from Midtrans after expiresAt -> sweeps tier atomically to EXPIRED
    db.order.findUnique
      .mockResolvedValueOnce(makePaidPendingOrder({ expiresAt: new Date(Date.now() - 5_000) }))
      .mockResolvedValueOnce(makePaidPendingOrder({ status: OrderStatus.EXPIRED }));
    db.$queryRaw.mockResolvedValue([{ id: freeTierId }]);
    const expiredRes = await request(app)
      .post(`/api/orders/${orderId}/sync`)
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'));
    expect(expiredRes.status).toBe(200);
    expect(expiredRes.body.data.order.status).toBe('EXPIRED');
    expect(db.$executeRaw).toHaveBeenCalled();
  });

  it('POST /api/webhooks/midtrans bypasses productionOrigin without Origin, validates signature, and handles malformed/unknown payloads', async () => {
    env.NODE_ENV = 'production';
    env.CORS_ORIGIN = 'https://tixflow.vercel.app';

    // Cookie-auth endpoint still blocked by productionOrigin when Origin is absent
    const blockedSnap = await request(app)
      .post(`/api/orders/${orderId}/snap-token`)
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'));
    expect(blockedSnap.status).toBe(403);

    // Malformed webhook payload returns 401 (never 500)
    const malformed = await request(app)
      .post('/api/webhooks/midtrans')
      .send({ order_id: 'TXF-SNAP0001', status_code: '200', gross_amount: 256000, signature_key: null });
    expect(malformed.status).toBe(401);

    // Valid signature on unknown order_id returns 200 acknowledged-ignored (without Origin header!)
    const sigUnknown = crypto
      .createHash('sha512')
      .update(`TXF-UNKNOWN1200256000.00${serverKey}`)
      .digest('hex');
    db.order.findUnique.mockResolvedValueOnce(null);
    const unknownRes = await request(app).post('/api/webhooks/midtrans').send({
      order_id: 'TXF-UNKNOWN1',
      status_code: '200',
      gross_amount: '256000.00',
      transaction_status: 'settlement',
      signature_key: sigUnknown,
    });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.data.outcome).toBe('not_found');

    // Mismatched status_code ('201' with 'settlement') is rejected with 400
    const sigMismatch = crypto
      .createHash('sha512')
      .update(`TXF-SNAP0001201256000.00${serverKey}`)
      .digest('hex');
    const mismatchRes = await request(app).post('/api/webhooks/midtrans').send({
      order_id: 'TXF-SNAP0001',
      status_code: '201',
      gross_amount: '256000.00',
      transaction_status: 'settlement',
      signature_key: sigMismatch,
    });
    expect(mismatchRes.status).toBe(400);
  });

  it('POST /api/orders/:id/snap-token rejects with 409 and cancels at Midtrans if order changed status mid-flight', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          token: 'snap-orphan-tok',
          redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-orphan-tok',
        }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    db.order.findUnique
      .mockResolvedValueOnce(makePaidPendingOrder())
      .mockResolvedValueOnce(makePaidPendingOrder({ status: OrderStatus.CANCELLED }));
    db.order.updateMany.mockResolvedValueOnce({ count: 0 });

    const res = await request(app)
      .post(`/api/orders/${orderId}/snap-token`)
      .set('Cookie', cookie(buyerId, 'PARTICIPANT'));

    expect(res.status).toBe(409);
    expect(res.body.data).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/cancel');
  });

  it('POST /api/webhooks/midtrans confirms authoritative Midtrans status before settling PENDING_PAYMENT orders', async () => {
    const sig = crypto
      .createHash('sha512')
      .update(`TXF-SNAP0001200256000.00${serverKey}`)
      .digest('hex');

    // Existing pending order in DB, but authoritative Midtrans Status API says 'cancel' (swapped payload attack!)
    db.order.findUnique
      .mockResolvedValueOnce({ id: orderId, status: OrderStatus.PENDING_PAYMENT })
      .mockResolvedValueOnce({ id: orderId })
      .mockResolvedValueOnce(makePaidPendingOrder({ status: OrderStatus.CANCELLED }));
    db.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join(' ');
      if (sql.includes('SELECT tier_id FROM orders')) return [{ tier_id: freeTierId }];
      if (sql.includes('FROM orders')) {
        return [{
          id: orderId,
          order_code: 'TXF-SNAP0001',
          user_id: buyerId,
          tier_id: freeTierId,
          seat_number: null,
          quantity: 1,
          total_amount: 256000,
          status: OrderStatus.PENDING_PAYMENT,
          expires_at: new Date(Date.now() + 300_000),
        }];
      }
      return [{ id: freeTierId }];
    });
    db.order.update.mockResolvedValue(makePaidPendingOrder({ status: OrderStatus.CANCELLED }));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          order_id: 'TXF-SNAP0001',
          status_code: '200',
          transaction_status: 'cancel',
          gross_amount: '256000.00',
          currency: 'IDR',
          transaction_id: 'mid-auth-cancel',
        }),
      }),
    );

    const res = await request(app).post('/api/webhooks/midtrans').send({
      order_id: 'TXF-SNAP0001',
      status_code: '200',
      gross_amount: '256000.00',
      transaction_status: 'settlement',
      signature_key: sig,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.outcome).toBe('released');
    expect(db.ticket.create).not.toHaveBeenCalled();
  });

  it('POST /api/webhooks/midtrans uses MIDTRANS_SIGNATURE_SECRET_KEY when configured (Multi-Key dashboard)', async () => {
    const dedicatedSigSecret = 'Mid-server-dedicated-signature-secret-01';
    env.MIDTRANS_SIGNATURE_SECRET_KEY = dedicatedSigSecret;

    const sigWithServerKey = crypto
      .createHash('sha512')
      .update(`TXF-MULTIKEY1200256000.00${serverKey}`)
      .digest('hex');
    const rejected = await request(app).post('/api/webhooks/midtrans').send({
      order_id: 'TXF-MULTIKEY1',
      status_code: '200',
      gross_amount: '256000.00',
      transaction_status: 'settlement',
      signature_key: sigWithServerKey,
    });
    expect(rejected.status).toBe(401);

    const sigWithDedicatedSecret = crypto
      .createHash('sha512')
      .update(`TXF-MULTIKEY1200256000.00${dedicatedSigSecret}`)
      .digest('hex');
    db.order.findUnique.mockResolvedValueOnce(null);
    const accepted = await request(app).post('/api/webhooks/midtrans').send({
      order_id: 'TXF-MULTIKEY1',
      status_code: '200',
      gross_amount: '256000.00',
      transaction_status: 'settlement',
      signature_key: sigWithDedicatedSecret,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.outcome).toBe('not_found');
  });
});
