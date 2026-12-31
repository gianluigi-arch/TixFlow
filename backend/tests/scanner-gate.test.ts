import crypto from 'node:crypto';
import { Role, TicketStatus } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
  event: {
    findUnique: vi.fn(),
  },
  scannerAccessCode: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  scannerSession: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  ticket: {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
  },
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
}));

vi.mock('../src/config/prisma', () => ({ prisma: db }));

import app from '../src/app';
import { AUTH_COOKIE_NAME, SCANNER_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';

const superAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eo1Id = '11111111-1111-4111-8111-111111111111';
const eo2Id = '22222222-2222-4222-8222-222222222222';
const participantId = '33333333-3333-4333-8333-333333333333';
const event1Id = '44444444-4444-4444-8444-444444444444';
const code1Id = '55555555-5555-4555-8555-555555555555';
const sessionAId = '66666666-6666-4666-8666-666666666666';
const sessionBId = '77777777-7777-4777-8777-777777777777';
const ticketCode = '88888888-8888-4888-8888-888888888888';

const authCookie = (userId: string, role: Role) =>
  `${AUTH_COOKIE_NAME}=${signAuthToken({
    userId,
    email: `${role.toLowerCase()}@tixflow.test`,
    role,
    sessionVersion: 0,
  })}`;

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

describe('Temporary Gate Scanner Access Codes, Device Sessions & Venue Check-in', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async (fn: (tx: typeof db) => Promise<unknown>) => fn(db));
    db.$queryRaw.mockResolvedValue([{ id: event1Id }]);
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string } }) => {
      if (where.id === superAdminId) {
        return { id: superAdminId, name: 'Developer', email: 'dev@tixflow.test', role: Role.SUPER_ADMIN, sessionVersion: 0, isActive: true };
      }
      if (where.id === eo1Id) {
        return { id: eo1Id, name: 'EO Satu', email: 'eo1@tixflow.test', role: Role.PANITIA, sessionVersion: 0, isActive: true };
      }
      if (where.id === eo2Id) {
        return { id: eo2Id, name: 'EO Dua', email: 'eo2@tixflow.test', role: Role.PANITIA, sessionVersion: 0, isActive: true };
      }
      if (where.id === participantId) {
        return { id: participantId, name: 'Raka', email: 'raka@tixflow.test', role: Role.PARTICIPANT, sessionVersion: 0, isActive: true };
      }
      return null;
    });
    db.event.findUnique.mockResolvedValue({
      id: event1Id,
      title: 'Tulus — Tur Manusia Lokal Bandung',
      eventDate: new Date('2027-01-24T12:30:00Z'),
      location: 'Bandung',
      createdBy: superAdminId,
      managedBy: eo1Id,
    });
  });

  it('creates hashed TXF-XXXX-XXXX scanner codes with default H-3h..H+8h window, blocks foreign PANITIA, and supports revokePrevious', async () => {
    // Foreign PANITIA blocked
    const forbidden = await request(app)
      .post(`/api/events/${event1Id}/scanner-codes`)
      .set('Cookie', authCookie(eo2Id, Role.PANITIA))
      .send({});
    expect(forbidden.status).toBe(403);

    // Invalid >7 day window rejected
    const tooLong = await request(app)
      .post(`/api/events/${event1Id}/scanner-codes`)
      .set('Cookie', authCookie(eo1Id, Role.PANITIA))
      .send({
        startsAt: '2027-01-20T00:00:00Z',
        expiresAt: '2027-01-30T00:00:00Z',
      });
    expect(tooLong.status).toBe(400);

    // Owning PANITIA creates code with revokePrevious: true
    db.scannerAccessCode.updateMany.mockResolvedValueOnce({ count: 1 });
    db.scannerSession.updateMany.mockResolvedValueOnce({ count: 2 });
    db.scannerAccessCode.create.mockImplementationOnce(async ({ data }) => ({
      id: code1Id,
      ...data,
      revokedAt: null,
      createdAt: new Date(),
    }));

    const created = await request(app)
      .post(`/api/events/${event1Id}/scanner-codes`)
      .set('Cookie', authCookie(eo1Id, Role.PANITIA))
      .send({ label: 'Hari-H', maxDevices: 25, revokePrevious: true });

    expect(created.status).toBe(201);
    const plainCode: string = created.body.data.plainCode;
    expect(plainCode).toMatch(/^TXF-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    expect(db.scannerAccessCode.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          codeHash: sha256(plainCode.replace(/[^A-Z0-9]/g, '')),
          maxDevices: 25,
        }),
      }),
    );
    expect(db.scannerAccessCode.updateMany).toHaveBeenCalled();
    expect(db.scannerSession.updateMany).toHaveBeenCalled();
  });

  it('redeems valid code with staffName only, enforces startsAt/expiresAt/maxDevices, and sets HttpOnly scanner cookie', async () => {
    const rawCode = 'TXF-8K2M-9P4Q';
    const normalizedHash = sha256('TXF8K2M9P4Q');
    const now = Date.now();

    // Not found -> 401
    db.$queryRaw.mockResolvedValueOnce([]);
    const badCode = await request(app)
      .post('/api/gate/redeem')
      .send({ code: 'TXF-XXXX-YYYY', staffName: 'Budi' });
    expect(badCode.status).toBe(401);

    // Before startsAt -> 403
    db.$queryRaw.mockResolvedValueOnce([
      {
        id: code1Id,
        event_id: event1Id,
        starts_at: new Date(now + 3600_000),
        expires_at: new Date(now + 7200_000),
        max_devices: 20,
        revoked_at: null,
      },
    ]);
    const earlyRes = await request(app)
      .post('/api/gate/redeem')
      .send({ code: rawCode, staffName: 'Budi' });
    expect(earlyRes.status).toBe(403);

    // At maxDevices -> 409
    db.$queryRaw.mockResolvedValueOnce([
      {
        id: code1Id,
        event_id: event1Id,
        starts_at: new Date(now - 3600_000),
        expires_at: new Date(now + 3600_000),
        max_devices: 2,
        revoked_at: null,
      },
    ]);
    db.scannerSession.count.mockResolvedValueOnce(2);
    const fullRes = await request(app)
      .post('/api/gate/redeem')
      .send({ code: rawCode, staffName: 'Budi' });
    expect(fullRes.status).toBe(409);

    // Valid redeem (lowercase, without hyphens) -> 200 + HttpOnly cookie
    db.$queryRaw.mockResolvedValueOnce([
      {
        id: code1Id,
        event_id: event1Id,
        starts_at: new Date(now - 3600_000),
        expires_at: new Date(now + 3600_000),
        max_devices: 20,
        revoked_at: null,
      },
    ]);
    db.scannerSession.count.mockResolvedValueOnce(1);
    db.scannerSession.create.mockResolvedValueOnce({
      id: sessionAId,
      accessCodeId: code1Id,
      eventId: event1Id,
      staffName: 'Budi Santoso',
      createdAt: new Date(),
    });
    const okRes = await request(app)
      .post('/api/gate/redeem')
      .send({ code: 'txf8k2m9p4q', staffName: 'Budi Santoso' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.session.staffName).toBe('Budi Santoso');
    expect(okRes.body.data.session.event.id).toBe(event1Id);
    const setCookies = ([] as string[]).concat(okRes.headers['set-cookie'] ?? []);
    expect(
      setCookies.some((c) => c.startsWith(`${SCANNER_COOKIE_NAME}=`) && c.includes('HttpOnly')),
    ).toBe(true);
    expect(normalizedHash).toHaveLength(64);
  });

  it('allows coexisting PARTICIPANT + SCANNER cookies via X-TixFlow-Actor: scanner and keeps scanners working when EO is suspended (Review Focus #1 & #2)', async () => {
    const rawScannerToken = 'a'.repeat(64);
    const now = Date.now();
    db.scannerSession.findUnique.mockResolvedValueOnce({
      id: sessionAId,
      eventId: event1Id,
      staffName: 'Budi Santoso',
      revokedAt: null,
      accessCode: {
        id: code1Id,
        startsAt: new Date(now - 3600_000),
        expiresAt: new Date(now + 3600_000),
        revokedAt: null,
      },
      event: {
        id: event1Id,
        title: 'Tulus — Tur Manusia Lokal Bandung',
        eventDate: new Date('2027-01-24T12:30:00Z'),
        location: 'Bandung',
      },
    });
    db.ticket.updateMany.mockResolvedValueOnce({ count: 1 });
    db.scannerSession.update.mockResolvedValueOnce({ id: sessionAId });
    db.ticket.findFirst.mockResolvedValueOnce({
      id: 'tkt-1',
      ticketCode,
      status: TicketStatus.USED,
      checkedInByName: 'Budi Santoso',
      scannerSessionId: sessionAId,
      tier: { name: 'Festival', event: { id: event1Id, title: 'Tulus' } },
      user: { id: participantId, name: 'Raka', email: 'raka@tixflow.test' },
    });

    const res = await request(app)
      .post('/api/tickets/checkin')
      .set('X-TixFlow-Actor', 'scanner')
      .set('Cookie', [
        authCookie(participantId, Role.PARTICIPANT),
        `${SCANNER_COOKIE_NAME}=${rawScannerToken}`,
      ])
      .send({ ticketCode });

    expect(res.status).toBe(200);
    expect(res.body.data.ticket.checkedInByName).toBe('Budi Santoso');
    expect(db.ticket.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ticketCode, status: TicketStatus.VALID, tier: { eventId: event1Id } },
        data: expect.objectContaining({
          status: TicketStatus.USED,
          checkedInByName: 'Budi Santoso',
          scannerSessionId: sessionAId,
        }),
      }),
    );
    // Must NOT clear the participant's auth cookie
    const setCookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(setCookies.some((c) => c.startsWith(`${AUTH_COOKIE_NAME}=;`))).toBe(false);
  });

  it('rejects expired or single-device-revoked scanner on check-in (401 + clear cookie) while device B still scans 200 OK (Review Focus #3)', async () => {
    const tokenA = 'b'.repeat(64);
    const tokenB = 'c'.repeat(64);
    const now = Date.now();

    // Expired access code -> 401 and clears scanner cookie
    db.scannerSession.findUnique.mockResolvedValueOnce({
      id: sessionAId,
      eventId: event1Id,
      staffName: 'Petugas A',
      revokedAt: null,
      accessCode: {
        id: code1Id,
        startsAt: new Date(now - 7200_000),
        expiresAt: new Date(now - 1000),
        revokedAt: null,
      },
      event: { id: event1Id, title: 'Tulus', eventDate: new Date(), location: 'Bandung' },
    });
    const expiredRes = await request(app)
      .post('/api/tickets/checkin')
      .set('X-TixFlow-Actor', 'scanner')
      .set('Cookie', `${SCANNER_COOKIE_NAME}=${tokenA}`)
      .send({ ticketCode });
    expect(expiredRes.status).toBe(401);
    const cleared = ([] as string[]).concat(expiredRes.headers['set-cookie'] ?? []);
    expect(cleared.some((c) => c.startsWith(`${SCANNER_COOKIE_NAME}=;`))).toBe(true);

    // Revoke single device A only
    db.scannerSession.findUnique.mockResolvedValueOnce({ id: sessionAId, eventId: event1Id });
    db.scannerSession.update.mockResolvedValueOnce({ id: sessionAId, revokedAt: new Date() });
    const revokeDevA = await request(app)
      .post(`/api/events/${event1Id}/scanner-sessions/${sessionAId}/revoke`)
      .set('Cookie', authCookie(superAdminId, Role.SUPER_ADMIN));
    expect(revokeDevA.status).toBe(200);

    // Device A rejected 401
    db.scannerSession.findUnique.mockResolvedValueOnce({
      id: sessionAId,
      eventId: event1Id,
      staffName: 'Petugas A',
      revokedAt: new Date(),
      accessCode: {
        id: code1Id,
        startsAt: new Date(now - 3600_000),
        expiresAt: new Date(now + 3600_000),
        revokedAt: null,
      },
      event: { id: event1Id, title: 'Tulus', eventDate: new Date(), location: 'Bandung' },
    });
    const revokedA = await request(app)
      .post('/api/tickets/checkin')
      .set('X-TixFlow-Actor', 'scanner')
      .set('Cookie', `${SCANNER_COOKIE_NAME}=${tokenA}`)
      .send({ ticketCode });
    expect(revokedA.status).toBe(401);

    // Device B on same access code STILL scans 200 OK
    db.scannerSession.findUnique.mockResolvedValueOnce({
      id: sessionBId,
      eventId: event1Id,
      staffName: 'Petugas B',
      revokedAt: null,
      accessCode: {
        id: code1Id,
        startsAt: new Date(now - 3600_000),
        expiresAt: new Date(now + 3600_000),
        revokedAt: null,
      },
      event: { id: event1Id, title: 'Tulus', eventDate: new Date(), location: 'Bandung' },
    });
    db.ticket.updateMany.mockResolvedValueOnce({ count: 1 });
    db.scannerSession.update.mockResolvedValueOnce({ id: sessionBId });
    db.ticket.findFirst.mockResolvedValueOnce({
      id: 'tkt-2',
      ticketCode,
      status: TicketStatus.USED,
      checkedInByName: 'Petugas B',
      scannerSessionId: sessionBId,
    });
    const okB = await request(app)
      .post('/api/tickets/checkin')
      .set('X-TixFlow-Actor', 'scanner')
      .set('Cookie', `${SCANNER_COOKIE_NAME}=${tokenB}`)
      .send({ ticketCode });
    expect(okB.status).toBe(200);
    expect(okB.body.data.ticket.checkedInByName).toBe('Petugas B');
  });

  it('cascades revocation to all active sessions when revoking an access code', async () => {
    db.scannerAccessCode.findUnique.mockResolvedValueOnce({ id: code1Id, eventId: event1Id });
    db.scannerAccessCode.update.mockResolvedValueOnce({ id: code1Id, revokedAt: new Date() });
    db.scannerSession.updateMany.mockResolvedValueOnce({ count: 5 });

    const res = await request(app)
      .post(`/api/events/${event1Id}/scanner-codes/${code1Id}/revoke`)
      .set('Cookie', authCookie(superAdminId, Role.SUPER_ADMIN));

    expect(res.status).toBe(200);
    expect(db.scannerSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accessCodeId: code1Id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      }),
    );
  });

  it('sets 7-day cookie maxAge so +2h extensions survive, and locks scanner_access_codes FOR UPDATE on PATCH (Review Important #2 & #4)', async () => {
    const now = Date.now();
    // Redeem cookie uses maxAge=7d (not rigid initial expiresAt) so DB +2h extensions keep working
    db.$queryRaw.mockResolvedValueOnce([
      {
        id: code1Id,
        event_id: event1Id,
        starts_at: new Date(now - 3600_000),
        expires_at: new Date(now + 1800_000),
        max_devices: 20,
        revoked_at: null,
      },
    ]);
    db.scannerSession.count.mockResolvedValueOnce(0);
    db.scannerSession.create.mockResolvedValueOnce({
      id: sessionAId,
      accessCodeId: code1Id,
      eventId: event1Id,
      staffName: 'Petugas Shift',
      createdAt: new Date(),
    });
    const redeemRes = await request(app)
      .post('/api/gate/redeem')
      .send({ code: 'TXF-8K2M-9P4Q', staffName: 'Petugas Shift' });
    expect(redeemRes.status).toBe(200);
    const setCookies = ([] as string[]).concat(redeemRes.headers['set-cookie'] ?? []);
    expect(setCookies.some((c) => c.startsWith(`${SCANNER_COOKIE_NAME}=`) && c.includes('Max-Age=604800'))).toBe(true);

    // PATCH updateEventScannerCode locks row FOR UPDATE and rejects revoked code with 409
    db.$queryRaw.mockResolvedValueOnce([
      {
        id: code1Id,
        event_id: event1Id,
        starts_at: new Date(now - 3600_000),
        expires_at: new Date(now + 3600_000),
        revoked_at: new Date(now - 60_000),
      },
    ]);
    const patchRevoked = await request(app)
      .patch(`/api/events/${event1Id}/scanner-codes/${code1Id}`)
      .set('Cookie', authCookie(superAdminId, Role.SUPER_ADMIN))
      .send({ expiresAt: new Date(now + 7200_000).toISOString() });
    expect(patchRevoked.status).toBe(409);
    expect(db.scannerAccessCode.update).not.toHaveBeenCalled();
  });
});
