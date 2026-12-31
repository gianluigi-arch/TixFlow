import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() }, event: { findMany: vi.fn(), findUnique: vi.fn() },
  ticketTier: { create: vi.fn() }, order: { findMany: vi.fn() },
  ticket: { updateMany: vi.fn(), findFirst: vi.fn() }, $transaction: vi.fn(), $queryRaw: vi.fn(),
}));
vi.mock('../src/config/prisma', () => ({ prisma: db }));
import app from '../src/app';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';
const owner = '11111111-1111-4111-8111-111111111111', outsider = '22222222-2222-4222-8222-222222222222';
const eventId = '33333333-3333-4333-8333-333333333333', code = '44444444-4444-4444-8444-444444444444';
const cookie = (id: string, role: 'PANITIA' | 'PARTICIPANT' = 'PANITIA') => `${AUTH_COOKIE_NAME}=${signAuthToken({ userId: id, email: 'staff@example.test', role })}`;
describe('Event-scoped staff access', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async fn => fn(db));
    db.user.findUnique.mockImplementation(async ({ where }) => ({ id: where.id, role: 'PANITIA', email: 'staff@example.test', sessionVersion: 0 }));
    db.order.findMany.mockResolvedValue([]); db.event.findMany.mockResolvedValue([]);
    db.event.findUnique.mockResolvedValue({ id: eventId, createdBy: owner, managedBy: owner, title: 'Local concert', ticketTiers: [] });
  });
  it('requires auth and the staff role for managed listing', async () => {
    expect((await request(app).get('/api/events/managed')).status).toBe(401);
    db.user.findUnique.mockResolvedValue({ id: owner, role: 'PARTICIPANT', sessionVersion: 0 });
    expect((await request(app).get('/api/events/managed').set('Cookie', cookie(owner, 'PARTICIPANT'))).status).toBe(403);
  });
  it('filters managed events in the database but leaves public catalog available', async () => {
    expect((await request(app).get('/api/events/managed').set('Cookie', cookie(owner))).status).toBe(200);
    expect(db.event.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { managedBy: owner } }));
    expect((await request(app).get('/api/events')).status).toBe(200);
    expect(db.event.findMany.mock.lastCall?.[0].where).toBeUndefined();
  });
  it('rejects cross-owner tier creation before mutation', async () => {
    const response = await request(app).post(`/api/events/${eventId}/tiers`).set('Cookie', cookie(outsider)).send({ name: 'VIP', price: 10000, totalQuota: 10 });
    expect(response.status).toBe(403); expect(db.ticketTier.create).not.toHaveBeenCalled();
  });
  it('allows the event owner to create a tier', async () => {
    db.ticketTier.create.mockResolvedValue({ id: 'tier' });
    expect((await request(app).post(`/api/events/${eventId}/tiers`).set('Cookie', cookie(owner)).send({ name: 'VIP', price: 10000, totalQuota: 10 })).status).toBe(201);
  });
  it('scopes scan updates and status reads, returning no foreign ticket details', async () => {
    db.ticket.updateMany.mockResolvedValue({ count: 0 }); db.ticket.findFirst.mockResolvedValue(null);
    const response = await request(app).post('/api/tickets/checkin').set('Cookie', cookie(outsider)).send({ ticketCode: code });
    expect(response.status).toBe(404); expect(response.body.data).toBeUndefined();
    expect(db.ticket.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ticketCode: code, status: 'VALID', tier: { event: { managedBy: outsider } } } }));
    expect(db.ticket.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { ticketCode: code, tier: { event: { managedBy: outsider } } } }));
  });
});
