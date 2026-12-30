import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
const db = vi.hoisted(() => ({ user: { findUnique: vi.fn(), updateMany: vi.fn() } }));
vi.mock('../src/config/prisma', () => ({ prisma: db }));
import app from '../src/app';
import { env } from '../src/config/env';
import { signAuthToken, AUTH_COOKIE_NAME } from '../src/utils/jwt';
const userId = '11111111-1111-4111-8111-111111111111';
const payload = { userId, email: 'user@example.test', role: 'PANITIA' as const };
const cookie = (version = 0) => `${AUTH_COOKIE_NAME}=${signAuthToken({ ...payload, sessionVersion: version })}`;
describe('Persistent session revocation', () => {
  beforeEach(() => { vi.resetAllMocks(); db.user.findUnique.mockResolvedValue({ id: userId, ...payload, sessionVersion: 0 }); });
  it('accepts current session', async () => {
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie())).status).toBe(200);
  });
  it.each([null, { ...payload, sessionVersion: 1 }, { ...payload, sessionVersion: 0, role: 'PARTICIPANT' }])('rejects removed or changed user %j', async (user) => {
    db.user.findUnique.mockResolvedValue(user);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie())).status).toBe(401);
  });
  it('rejects legacy JWT without session version', async () => {
    const old = jwt.sign(payload, env.JWT_SECRET, { expiresIn: '1h' });
    expect((await request(app).get('/api/auth/me').set('Cookie', `${AUTH_COOKIE_NAME}=${old}`)).status).toBe(401);
  });
  it('logout revokes the token, and replaying logout cannot revoke a fresh login', async () => {
    let version = 0;
    db.user.findUnique.mockImplementation(async () => ({ id: userId, ...payload, sessionVersion: version }));
    db.user.updateMany.mockImplementation(async ({ where }) => {
      if (where.sessionVersion !== version) return { count: 0 };
      version++; return { count: 1 };
    });
    const old = cookie();
    expect((await request(app).post('/api/auth/logout').set('Cookie', old)).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', old)).status).toBe(401);
    await request(app).post('/api/auth/logout').set('Cookie', old);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie(1))).status).toBe(200);
  });
  it('fails closed during database outage and does not report successful logout', async () => {
    db.user.findUnique.mockRejectedValue(new Error('DB unavailable'));
    db.user.updateMany.mockRejectedValue(new Error('DB unavailable'));
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie())).status).toBe(500);
    expect((await request(app).post('/api/auth/logout').set('Cookie', cookie())).status).toBe(500);
  });
});
