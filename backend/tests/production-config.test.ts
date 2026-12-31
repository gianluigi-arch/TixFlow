import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnvironment } from '../src/config/envSchema';
import { env } from '../src/config/env';
import { getAuthCookieOptions, getClearCookieOptions } from '../src/utils/jwt';
import { isGateAllowedPath, productionOrigin } from '../src/middlewares/productionOrigin';
import { Request, Response } from 'express';
import request from 'supertest';
import app from '../src/app';
const production = {
  NODE_ENV: 'production', JWT_SECRET: 'f82a59d6310c4a7b9d20e86f53a41c7e',
  DATABASE_URL: 'postgresql://app:6ad3f8b190e4c762@db:5432/tixflow',
  CORS_ORIGIN: 'https://tickets.example.com',
};
describe('Production configuration guardrails', () => {
  it('accepts explicit secure configuration and trusts no proxy by default', () => {
    expect(parseEnvironment(production).TRUST_PROXY_CIDRS).toEqual([]);
  });
  it.each([
    ['JWT_SECRET', 'short'], ['JWT_SECRET', 'tixflow-docker-jwt-secret-key-change-in-production'],
    ['JWT_SECRET', 'change-this-super-secret-jwt-key-in-production-min-32-chars'],
    ['DATABASE_URL', 'postgresql://postgres:postgres@db:5432/tixflow'],
    ['DATABASE_URL', 'postgresql://postgres@db:5432/tixflow'],
    ['CORS_ORIGIN', 'http://localhost:3000'], ['CORS_ORIGIN', '*'],
    ['CORS_ORIGIN', 'https://tickets.example.com/path'], ['CORS_ORIGIN', 'https://*.example.com'],
    ['COOKIE_SECURE', 'false'], ['PAYMENT_SIMULATION', 'true'], ['ALLOW_DEMO_SEED', 'true'],
    ['TRUST_PROXY_CIDRS', 'true'], ['TRUST_PROXY_CIDRS', '0.0.0.0/0'], ['TRUST_PROXY_CIDRS', '::/0'],
    ['JWT_EXPIRES_IN', 'forever'],
  ])('rejects unsafe %s=%s', (key, value) => {
    expect(() => parseEnvironment({ ...production, [key]: value })).toThrow();
  });
  it('allows deliberate development defaults', () => {
    expect(parseEnvironment({ NODE_ENV: 'development', JWT_SECRET: 'development-only-secret', DATABASE_URL: 'postgresql://postgres:postgres@localhost/test', COOKIE_SECURE: 'false' }).NODE_ENV).toBe('development');
  });
  it('accepts only explicit proxy addresses/subnets', () => {
    expect(parseEnvironment({ ...production, TRUST_PROXY_CIDRS: '127.0.0.1/32,::1,172.18.0.2' }).TRUST_PROXY_CIDRS).toHaveLength(3);
  });
  it('does not print secrets or credentials in validation errors', () => {
    const password = 'short-private';
    try { parseEnvironment({ ...production, DATABASE_URL: `postgresql://app:${password}@db/test` }); }
    catch (error) { expect(String(error)).not.toContain(password); expect(String(error)).not.toContain('postgresql://'); return; }
    throw new Error('Expected validation failure');
  });
  it('requires Midtrans keys when PAYMENT_PROVIDER=midtrans without leaking keys', () => {
    const secretVal = 'SB-Mid-short';
    expect(() => parseEnvironment({ ...production, PAYMENT_PROVIDER: 'midtrans' })).toThrow();
    try {
      parseEnvironment({ ...production, PAYMENT_PROVIDER: 'midtrans', MIDTRANS_SERVER_KEY: secretVal });
    } catch (error) {
      expect(String(error)).not.toContain(secretVal);
    }
    const ok = parseEnvironment({
      ...production,
      PAYMENT_PROVIDER: 'midtrans',
      MIDTRANS_SERVER_KEY: 'SB-Mid-server-valid-test-key',
      MIDTRANS_CLIENT_KEY: 'SB-Mid-client-valid-test-key',
    });
    expect(ok.PAYMENT_PROVIDER).toBe('midtrans');
    expect(ok.MIDTRANS_IS_PRODUCTION).toBe('false');
  });
  it('accepts bounded TRUST_PROXY_HOPS (1 or 2) and rejects invalid or conflicting proxy config', () => {
    expect(parseEnvironment({ ...production, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS).toBe(1);
    expect(parseEnvironment({ ...production, TRUST_PROXY_HOPS: '2' }).TRUST_PROXY_HOPS).toBe(2);
    for (const bad of ['0', '3', '-1', 'true', 'abc']) {
      expect(() => parseEnvironment({ ...production, TRUST_PROXY_HOPS: bad })).toThrow();
    }
    expect(() =>
      parseEnvironment({ ...production, TRUST_PROXY_HOPS: '1', TRUST_PROXY_CIDRS: '127.0.0.1/32' }),
    ).toThrow();
  });
  it('validates optional GATE_ORIGIN and normalizes empty values to undefined', () => {
    expect(parseEnvironment({ ...production, GATE_ORIGIN: '' }).GATE_ORIGIN).toBeUndefined();
    expect(parseEnvironment({ ...production, GATE_ORIGIN: '   ' }).GATE_ORIGIN).toBeUndefined();
    expect(parseEnvironment({ ...production, GATE_ORIGIN: 'https://gate.example.com' }).GATE_ORIGIN).toBe('https://gate.example.com');
    expect(parseEnvironment({
      NODE_ENV: 'development',
      JWT_SECRET: 'development-only-secret',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost/test',
      GATE_ORIGIN: 'http://localhost:3001',
    }).GATE_ORIGIN).toBe('http://localhost:3001');
    for (const bad of ['http://localhost:3001', '*', 'https://gate.example.com/path', 'https://gate.example.com/', 'https://*.example.com']) {
      expect(() => parseEnvironment({ ...production, GATE_ORIGIN: bad })).toThrow();
    }
  });
});
describe('Production cookie and Origin enforcement', () => {
  const saved = { ...env };
  afterEach(() => Object.assign(env, saved));
  it('always uses Secure, HttpOnly, SameSite=Lax cookies in production', () => {
    env.NODE_ENV = 'production'; env.COOKIE_SECURE = 'false';
    for (const options of [getAuthCookieOptions(), getClearCookieOptions()]) expect(options).toMatchObject({ secure: true, httpOnly: true, sameSite: 'lax' });
  });
  it.each([undefined, 'https://attacker.example.com', 'null'])('rejects a production write from %s', (origin) => {
    env.NODE_ENV = 'production'; env.CORS_ORIGIN = production.CORS_ORIGIN;
    const next = vi.fn();
    productionOrigin({ method: 'POST', originalUrl: '/api/auth/logout', path: '/api/auth/logout', get: () => origin } as unknown as Request, {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
  it('enforces Origin on real Express routes and keeps health accessible', async () => {
    env.NODE_ENV = 'production'; env.CORS_ORIGIN = production.CORS_ORIGIN;
    expect((await request(app).post('/api/auth/logout')).status).toBe(403);
    expect((await request(app).post('/api/auth/logout').set('Origin', 'https://other.example.com')).status).toBe(403);
    const logout = await request(app).post('/api/auth/logout').set('Origin', production.CORS_ORIGIN);
    expect(logout.status).toBe(200);
    expect(String(logout.headers['set-cookie'])).toContain('Secure');
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
  it('allows the configured frontend and read-only health checks', () => {
    env.NODE_ENV = 'production'; env.CORS_ORIGIN = production.CORS_ORIGIN;
    for (const req of [{ method: 'POST', originalUrl: '/api/orders', get: () => production.CORS_ORIGIN }, { method: 'GET', originalUrl: '/api/health', get: () => undefined }]) {
      const next = vi.fn(); productionOrigin(req as unknown as Request, {} as Response, next);
      expect(next).toHaveBeenCalledWith();
    }
  });
  it('isolates GATE_ORIGIN strictly to gate and check-in endpoints', async () => {
    const gateOrigin = 'https://gate.example.com';
    env.NODE_ENV = 'production';
    env.CORS_ORIGIN = production.CORS_ORIGIN;
    env.GATE_ORIGIN = gateOrigin;

    expect(isGateAllowedPath('/api/gate/redeem')).toBe(true);
    expect(isGateAllowedPath('/api/gate/logout?from=mobile')).toBe(true);
    expect(isGateAllowedPath('/api/tickets/checkin')).toBe(true);
    for (const denied of [
      '/api/auth/logout',
      '/api/orders',
      '/api/admin/organizers',
      '/api/gate/../auth/logout',
      '/api/gate/%2e%2e/auth/logout',
      '/api/gate/%2fauth',
      '/api/gate/%5cauth',
      '/api/gate\\auth',
      '/api/gate-evil',
      '/api/tickets/checkin/',
      '/api/tickets/checkin-other',
      '/api/gate//redeem',
    ]) {
      expect(isGateAllowedPath(denied)).toBe(false);
      const next = vi.fn();
      productionOrigin({ method: 'POST', originalUrl: denied, path: denied, get: () => gateOrigin } as unknown as Request, {} as Response, next);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    }

    const gateLogout = await request(app).post('/api/gate/logout').set('Origin', gateOrigin);
    expect(gateLogout.status).toBe(200);
    expect(gateLogout.headers['access-control-allow-origin']).toBe(gateOrigin);

    const gateSessionPreflight = await request(app)
      .options('/api/gate/session')
      .set('Origin', gateOrigin)
      .set('Access-Control-Request-Method', 'GET');
    expect(gateSessionPreflight.headers['access-control-allow-origin']).toBe(gateOrigin);

    const authLogoutFromGate = await request(app).post('/api/auth/logout').set('Origin', gateOrigin);
    expect(authLogoutFromGate.status).toBe(403);
    expect(authLogoutFromGate.headers['access-control-allow-origin']).toBeUndefined();

    const authMeFromGate = await request(app).get('/api/auth/me').set('Origin', gateOrigin);
    expect(authMeFromGate.headers['access-control-allow-origin']).toBeUndefined();

    const adminPaymentsFromGate = await request(app).get('/api/admin/payments').set('Origin', gateOrigin);
    expect(adminPaymentsFromGate.headers['access-control-allow-origin']).toBeUndefined();

    const authPreflightFromGate = await request(app)
      .options('/api/auth/logout')
      .set('Origin', gateOrigin)
      .set('Access-Control-Request-Method', 'POST');
    expect(authPreflightFromGate.headers['access-control-allow-origin']).toBeUndefined();
  });
});
