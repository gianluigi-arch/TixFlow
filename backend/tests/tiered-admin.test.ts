import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  },
  event: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  ticketTier: {
    create: vi.fn(),
  },
  order: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  ticket: {
    count: vi.fn(),
  },
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
}));

vi.mock('../src/config/prisma', () => ({ prisma: db }));

import app from '../src/app';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';

const superAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eoId = '11111111-1111-4111-8111-111111111111';
const eo2Id = '22222222-2222-4222-8222-222222222222';
const eventId = '33333333-3333-4333-8333-333333333333';

const authCookie = (
  userId: string,
  role: 'SUPER_ADMIN' | 'PANITIA' | 'PARTICIPANT',
  sessionVersion = 0,
) =>
  `${AUTH_COOKIE_NAME}=${signAuthToken({
    userId,
    email: `${role.toLowerCase()}@tixflow.test`,
    role,
    sessionVersion,
  })}`;

describe('Tiered Auth, SUPER_ADMIN Event Provisioning & managedBy RBAC', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async (fn: (tx: typeof db) => Promise<unknown>) => fn(db));
    db.order.findMany.mockResolvedValue([]);
    db.order.count.mockResolvedValue(0);
    db.ticket.count.mockResolvedValue(0);
    db.$queryRaw.mockResolvedValue([{ id: eventId }]);
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string; email?: string } }) => {
      if (where.id === superAdminId) {
        return {
          id: superAdminId,
          name: 'TixFlow Developer',
          email: 'developer@tixflow.test',
          role: 'SUPER_ADMIN',
          sessionVersion: 0,
          isActive: true,
        };
      }
      if (where.id === eoId) {
        return {
          id: eoId,
          name: 'EO Satu',
          email: 'eo1@tixflow.test',
          role: 'PANITIA',
          sessionVersion: 0,
          isActive: true,
        };
      }
      if (where.id === eo2Id) {
        return {
          id: eo2Id,
          name: 'EO Dua',
          email: 'eo2@tixflow.test',
          role: 'PANITIA',
          sessionVersion: 0,
          isActive: true,
        };
      }
      return null;
    });
  });

  it('authenticates SUPER_ADMIN and rejects inactive accounts on both /me (401) and /login (403)', async () => {
    const meOk = await request(app)
      .get('/api/auth/me')
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'));
    expect(meOk.status).toBe(200);
    expect(meOk.body.data.user.role).toBe('SUPER_ADMIN');

    db.user.findUnique.mockResolvedValueOnce({
      id: eoId,
      name: 'Suspended EO',
      email: 'eo1@tixflow.test',
      role: 'PANITIA',
      sessionVersion: 0,
      isActive: false,
    });
    const meInactive = await request(app)
      .get('/api/auth/me')
      .set('Cookie', authCookie(eoId, 'PANITIA'));
    expect(meInactive.status).toBe(401);

    const passwordHash = await bcrypt.hash('Panitia123!', 10);
    db.user.findUnique.mockResolvedValueOnce({
      id: eoId,
      name: 'Suspended EO',
      email: 'eo1@tixflow.test',
      role: 'PANITIA',
      sessionVersion: 0,
      isActive: false,
      passwordHash,
      createdAt: new Date(),
    });
    const loginInactive = await request(app)
      .post('/api/auth/login')
      .send({ email: 'eo1@tixflow.test', password: 'Panitia123!' });
    expect(loginInactive.status).toBe(403);
  });

  it('blocks PANITIA from POST /api/events and requires XOR adminAccount or managedByUserId for SUPER_ADMIN', async () => {
    const baseEvent = {
      title: 'Konser Indie Jakarta 2027',
      description: 'Konser musik indie penuh energi di Jakarta Selatan.',
      eventDate: '2027-07-10T19:00:00+07:00',
      location: 'Senayan Park, DKI Jakarta',
    };

    const panitiaRes = await request(app)
      .post('/api/events')
      .set('Cookie', authCookie(eoId, 'PANITIA'))
      .send({ ...baseEvent, managedByUserId: eoId });
    expect(panitiaRes.status).toBe(403);

    const missingAdmin = await request(app)
      .post('/api/events')
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'))
      .send(baseEvent);
    expect(missingAdmin.status).toBe(400);

    const bothModes = await request(app)
      .post('/api/events')
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'))
      .send({
        ...baseEvent,
        managedByUserId: eoId,
        adminAccount: {
          name: 'EO Baru',
          email: 'baru@tixflow.test',
          password: 'Password123!',
        },
      });
    expect(bothModes.status).toBe(400);
  });

  it('creates event + dedicated PANITIA account atomically and rolls back cleanly on duplicate email (Review Focus #5)', async () => {
    const payload = {
      title: 'Konser Indie Jakarta 2027',
      description: 'Konser musik indie penuh energi di Jakarta Selatan.',
      eventDate: '2027-07-10T19:00:00+07:00',
      location: 'Senayan Park, DKI Jakarta',
      adminAccount: {
        name: 'Promotor Indie',
        email: 'indie@tixflow.test',
        password: 'Password123!',
      },
    };

    // Duplicate email -> 409 and event.create is NEVER called
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string; email?: string } }) => {
      if (where.id === superAdminId) {
        return {
          id: superAdminId,
          name: 'TixFlow Developer',
          email: 'developer@tixflow.test',
          role: 'SUPER_ADMIN',
          sessionVersion: 0,
          isActive: true,
        };
      }
      if (where.email === 'indie@tixflow.test') {
        return { id: 'existing-id' };
      }
      return null;
    });
    const dupRes = await request(app)
      .post('/api/events')
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'))
      .send(payload);
    expect(dupRes.status).toBe(409);
    expect(db.event.create).not.toHaveBeenCalled();

    // Fresh email -> creates PANITIA + Event with createdBy=superAdminId, managedBy=newAdmin.id
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string; email?: string } }) => {
      if (where.id === superAdminId) {
        return {
          id: superAdminId,
          name: 'TixFlow Developer',
          email: 'developer@tixflow.test',
          role: 'SUPER_ADMIN',
          sessionVersion: 0,
          isActive: true,
        };
      }
      return null;
    });
    const createdAdminId = '99999999-9999-4999-8999-999999999999';
    db.user.create.mockResolvedValueOnce({
      id: createdAdminId,
      name: 'Promotor Indie',
      email: 'indie@tixflow.test',
      role: 'PANITIA',
      isActive: true,
      createdAt: new Date(),
    });
    db.event.create.mockResolvedValueOnce({
      id: eventId,
      title: payload.title,
      description: payload.description,
      eventDate: new Date(payload.eventDate),
      location: payload.location,
      createdBy: superAdminId,
      managedBy: createdAdminId,
      ticketTiers: [],
      manager: {
        id: createdAdminId,
        name: 'Promotor Indie',
        email: 'indie@tixflow.test',
        isActive: true,
      },
    });

    const okRes = await request(app)
      .post('/api/events')
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'))
      .send(payload);
    expect(okRes.status).toBe(201);
    expect(db.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'indie@tixflow.test',
          role: 'PANITIA',
          isActive: true,
        }),
      }),
    );
    expect(db.event.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          createdBy: superAdminId,
          managedBy: createdAdminId,
        }),
      }),
    );
    expect(okRes.body.data.assignedAdmin.email).toBe('indie@tixflow.test');
  });

  it('scopes GET /api/events/managed by managedBy for PANITIA and unfiltered for SUPER_ADMIN', async () => {
    db.event.findMany.mockResolvedValue([]);

    const panitiaRes = await request(app)
      .get('/api/events/managed')
      .set('Cookie', authCookie(eoId, 'PANITIA'));
    expect(panitiaRes.status).toBe(200);
    expect(db.event.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { managedBy: eoId } }),
    );

    const superRes = await request(app)
      .get('/api/events/managed')
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'));
    expect(superRes.status).toBe(200);
    expect(db.event.findMany.mock.lastCall?.[0].where).toBeUndefined();
  });

  it('allows SUPER_ADMIN to add tiers to any event and reassign managedBy via PATCH /api/events/:id/manager', async () => {
    db.event.findUnique.mockResolvedValue({
      id: eventId,
      createdBy: superAdminId,
      managedBy: eoId,
      title: 'Konser Lokal',
      ticketTiers: [],
    });
    db.ticketTier.create.mockResolvedValueOnce({ id: 'tier-1', name: 'VIP', price: 200000, totalQuota: 20 });

    const tierRes = await request(app)
      .post(`/api/events/${eventId}/tiers`)
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'))
      .send({ name: 'VIP', price: 200000, totalQuota: 20 });
    expect(tierRes.status).toBe(201);

    // PANITIA cannot reassign manager
    const forbiddenReassign = await request(app)
      .patch(`/api/events/${eventId}/manager`)
      .set('Cookie', authCookie(eoId, 'PANITIA'))
      .send({ managedByUserId: eo2Id });
    expect(forbiddenReassign.status).toBe(403);

    // SUPER_ADMIN reassigns to active PANITIA eo2Id
    db.event.update.mockResolvedValueOnce({
      id: eventId,
      createdBy: superAdminId,
      managedBy: eo2Id,
      manager: { id: eo2Id, name: 'EO Dua', email: 'eo2@tixflow.test', isActive: true },
      ticketTiers: [],
    });
    const okReassign = await request(app)
      .patch(`/api/events/${eventId}/manager`)
      .set('Cookie', authCookie(superAdminId, 'SUPER_ADMIN'))
      .send({ managedByUserId: eo2Id });
    expect(okReassign.status).toBe(200);
    expect(okReassign.body.data.event.managedBy).toBe(eo2Id);
  });
});
