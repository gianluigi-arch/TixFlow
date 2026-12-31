import { OrderStatus, PaymentMethod, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  event: {
    findUnique: vi.fn(),
  },
  order: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  scannerAccessCode: {
    updateMany: vi.fn(),
  },
  scannerSession: {
    updateMany: vi.fn(),
  },
}));

vi.mock('../src/config/prisma', () => ({ prisma: db }));

import app from '../src/app';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';

const superAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eo1Id = '11111111-1111-4111-8111-111111111111';
const eo2Id = '22222222-2222-4222-8222-222222222222';
const buyerId = '33333333-3333-4333-8333-333333333333';
const event1Id = '44444444-4444-4444-8444-444444444444';
const event2Id = '55555555-5555-4555-8555-555555555555';

const cookie = (userId: string, role: Role) =>
  `${AUTH_COOKIE_NAME}=${signAuthToken({
    userId,
    email: `${role.toLowerCase()}@tixflow.test`,
    role,
    sessionVersion: 0,
  })}`;

describe('Admin Organizer Management & Role-Scoped Payment Monitor API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string } }) => {
      if (where.id === superAdminId) {
        return {
          id: superAdminId,
          name: 'Developer',
          email: 'developer@tixflow.test',
          role: Role.SUPER_ADMIN,
          sessionVersion: 0,
          isActive: true,
        };
      }
      if (where.id === eo1Id) {
        return {
          id: eo1Id,
          name: 'EO Satu',
          email: 'eo1@tixflow.test',
          role: Role.PANITIA,
          sessionVersion: 0,
          isActive: true,
        };
      }
      if (where.id === buyerId) {
        return {
          id: buyerId,
          name: 'Penonton',
          email: 'buyer@tixflow.test',
          role: Role.PARTICIPANT,
          sessionVersion: 0,
          isActive: true,
        };
      }
      return null;
    });
  });

  it('restricts organizer management to SUPER_ADMIN, blocks non-PANITIA targets, and suspends without revoking scanners', async () => {
    const panitiaList = await request(app)
      .get('/api/admin/organizers')
      .set('Cookie', cookie(eo1Id, Role.PANITIA));
    expect(panitiaList.status).toBe(403);

    db.user.findMany.mockResolvedValueOnce([
      {
        id: eo1Id,
        name: 'EO Satu',
        email: 'eo1@tixflow.test',
        role: Role.PANITIA,
        isActive: true,
        createdAt: new Date('2026-12-01T00:00:00Z'),
        managedEvents: [{ id: event1Id, title: 'Konser A', eventDate: new Date('2027-02-01T19:00:00Z') }],
      },
    ]);
    const superList = await request(app)
      .get('/api/admin/organizers')
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN));
    expect(superList.status).toBe(200);
    expect(superList.body.data.organizers).toHaveLength(1);

    // Refuse resetting password on a PARTICIPANT or SUPER_ADMIN
    const badTarget = await request(app)
      .post(`/api/admin/organizers/${buyerId}/reset-password`)
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN))
      .send({ newPassword: 'NewPassword123!' });
    expect(badTarget.status).toBe(400);

    // Reset password on PANITIA
    db.user.update.mockResolvedValueOnce({ id: eo1Id, email: 'eo1@tixflow.test', isActive: true });
    const resetRes = await request(app)
      .post(`/api/admin/organizers/${eo1Id}/reset-password`)
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN))
      .send({ newPassword: 'NewPassword123!' });
    expect(resetRes.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: eo1Id },
        data: expect.objectContaining({ passwordHash: expect.any(String) }),
      }),
    );

    // Revoke sessions increments sessionVersion
    db.user.update.mockResolvedValueOnce({ id: eo1Id, sessionVersion: 1 });
    const revokeRes = await request(app)
      .post(`/api/admin/organizers/${eo1Id}/revoke-sessions`)
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN));
    expect(revokeRes.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: eo1Id },
        data: { sessionVersion: { increment: 1 } },
      }),
    );

    // Suspend EO sets isActive=false and NEVER cascades to scanner tables (Review Focus #2)
    db.user.update.mockResolvedValueOnce({ id: eo1Id, name: 'EO Satu', email: 'eo1@tixflow.test', isActive: false });
    const suspendRes = await request(app)
      .patch(`/api/admin/organizers/${eo1Id}/status`)
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN))
      .send({ isActive: false });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.organizer.isActive).toBe(false);
    expect(db.scannerAccessCode.updateMany).not.toHaveBeenCalled();
    expect(db.scannerSession.updateMany).not.toHaveBeenCalled();
  });

  it('strips adminFee/totalAmount for PANITIA and rejects foreign eventId with 403 (Review Focus #4)', async () => {
    const sampleOrder = {
      id: 'ord-1',
      orderCode: 'TXF-11112222',
      status: OrderStatus.PAID,
      quantity: 1,
      seatNumber: null,
      amount: 250000,
      adminFee: 6000,
      totalAmount: 256000,
      paymentMethod: PaymentMethod.GOPAY,
      providerPaymentType: 'gopay',
      paymentRef: 'mid-ref-1',
      providerTransactionId: 'mid-tx-1',
      providerStatus: 'settlement',
      reconciliationNote: null,
      createdAt: new Date('2026-12-30T10:00:00Z'),
      expiresAt: new Date('2026-12-30T10:10:00Z'),
      paidAt: new Date('2026-12-30T10:02:00Z'),
      user: { id: buyerId, name: 'Raka', email: 'raka@tixflow.test' },
      tier: {
        id: 'tier-1',
        name: 'Festival',
        event: {
          id: event1Id,
          title: 'Konser A',
          managedBy: eo1Id,
          manager: { id: eo1Id, name: 'EO Satu', email: 'eo1@tixflow.test' },
        },
      },
      _count: { tickets: 1 },
    };

    // Foreign eventId rejected 403 for PANITIA
    db.event.findUnique.mockResolvedValueOnce({ id: event2Id, managedBy: eo2Id });
    const foreignRes = await request(app)
      .get(`/api/admin/payments?eventId=${event2Id}`)
      .set('Cookie', cookie(eo1Id, Role.PANITIA));
    expect(foreignRes.status).toBe(403);

    // PANITIA gets own event order with adminFee & totalAmount stripped
    db.event.findUnique.mockResolvedValueOnce({ id: event1Id, managedBy: eo1Id });
    db.order.count.mockResolvedValueOnce(1);
    db.order.findMany.mockResolvedValueOnce([sampleOrder]);
    const panitiaRes = await request(app)
      .get(`/api/admin/payments?eventId=${event1Id}`)
      .set('Cookie', cookie(eo1Id, Role.PANITIA));
    expect(panitiaRes.status).toBe(200);
    const panitiaRow = panitiaRes.body.data.orders[0];
    expect(panitiaRow.amount).toBe(250000);
    expect(panitiaRow.channel).toBe('GOPAY');
    expect('adminFee' in panitiaRow).toBe(false);
    expect('totalAmount' in panitiaRow).toBe(false);

    // SUPER_ADMIN gets full breakdown including adminFee & totalAmount
    db.order.count.mockResolvedValueOnce(1);
    db.order.findMany.mockResolvedValueOnce([sampleOrder]);
    const superRes = await request(app)
      .get('/api/admin/payments')
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN));
    expect(superRes.status).toBe(200);
    expect(superRes.body.data.orders[0].adminFee).toBe(6000);
    expect(superRes.body.data.orders[0].totalAmount).toBe(256000);
  });

  it('reconciles FREE, enum, and OTHER (credit_card) Midtrans channels 100% and strips platform totals for PANITIA (Review Focus #4)', async () => {
    const orders = [
      {
        status: OrderStatus.PAID,
        amount: 250000,
        adminFee: 6000,
        totalAmount: 256000,
        paymentMethod: PaymentMethod.GOPAY,
        providerPaymentType: 'gopay',
        reconciliationNote: null,
        tier: {
          event: {
            id: event1Id,
            title: 'Konser A',
            manager: { name: 'EO Satu' },
          },
        },
      },
      {
        status: OrderStatus.PAID,
        amount: 500000,
        adminFee: 13000,
        totalAmount: 513000,
        paymentMethod: null,
        providerPaymentType: 'credit_card',
        reconciliationNote: null,
        tier: {
          event: {
            id: event1Id,
            title: 'Konser A',
            manager: { name: 'EO Satu' },
          },
        },
      },
      {
        status: OrderStatus.PAID,
        amount: 0,
        adminFee: 0,
        totalAmount: 0,
        paymentMethod: null,
        providerPaymentType: null,
        reconciliationNote: null,
        tier: {
          event: {
            id: event1Id,
            title: 'Konser A',
            manager: { name: 'EO Satu' },
          },
        },
      },
      {
        status: OrderStatus.EXPIRED,
        amount: 100000,
        adminFee: 3000,
        totalAmount: 103000,
        paymentMethod: null,
        providerPaymentType: null,
        reconciliationNote: 'Late settlement after expiry',
        tier: {
          event: {
            id: event1Id,
            title: 'Konser A',
            manager: { name: 'EO Satu' },
          },
        },
      },
    ];

    // SUPER_ADMIN summary
    db.order.findMany.mockResolvedValueOnce(orders);
    const superSum = await request(app)
      .get('/api/admin/payments/summary')
      .set('Cookie', cookie(superAdminId, Role.SUPER_ADMIN));
    expect(superSum.status).toBe(200);
    const sData = superSum.body.data;
    expect(sData.totals.paidOrders).toBe(3);
    expect(sData.totals.organizerRevenue).toBe(750000);
    expect(sData.totals.platformFeeRevenue).toBe(19000);
    expect(sData.totals.grossRevenue).toBe(769000);
    expect(sData.totals.needsReconciliationCount).toBe(1);

    const sumCounts = sData.byPaymentMethod.reduce((acc: number, x: { count: number }) => acc + x.count, 0);
    const sumGross = sData.byPaymentMethod.reduce((acc: number, x: { totalAmount: number }) => acc + x.totalAmount, 0);
    expect(sumCounts).toBe(sData.totals.paidOrders);
    expect(sumGross).toBe(sData.totals.grossRevenue);
    expect(sData.byPaymentMethod).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ method: 'GOPAY', count: 1, amount: 250000, totalAmount: 256000 }),
        expect.objectContaining({ method: 'OTHER', count: 1, amount: 500000, totalAmount: 513000 }),
        expect.objectContaining({ method: 'FREE', count: 1, amount: 0, totalAmount: 0 }),
      ]),
    );
    expect(sData.byEvent).toHaveLength(1);

    // PANITIA summary omits grossRevenue, platformFeeRevenue, byEvent, and byPaymentMethod[].totalAmount
    db.order.findMany.mockResolvedValueOnce(orders);
    const panitiaSum = await request(app)
      .get('/api/admin/payments/summary')
      .set('Cookie', cookie(eo1Id, Role.PANITIA));
    expect(panitiaSum.status).toBe(200);
    const pData = panitiaSum.body.data;
    expect(pData.totals.organizerRevenue).toBe(750000);
    expect('grossRevenue' in pData.totals).toBe(false);
    expect('platformFeeRevenue' in pData.totals).toBe(false);
    expect('byEvent' in pData).toBe(false);
    for (const ch of pData.byPaymentMethod) {
      expect('totalAmount' in ch).toBe(false);
    }
  });
});
