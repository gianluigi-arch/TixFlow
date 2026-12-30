import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Request, Response } from 'express';
const db = vi.hoisted(() => ({ $transaction: vi.fn() }));
vi.mock('../src/config/prisma', () => ({ prisma: db }));
import { payOrder } from '../src/controllers/order.controller';
import { env } from '../src/config/env';

const request = {
  user: { userId: 'owner', role: 'PARTICIPANT', email: 'owner@example.test' },
  params: { id: 'order' }, body: { paymentMethod: 'QRIS' },
} as unknown as Request;

describe('Payment settlement boundary', () => {
  beforeEach(() => { vi.clearAllMocks(); env.NODE_ENV = 'test'; env.PAYMENT_SIMULATION = 'false'; });
  it.each(['false', 'true'] as const)('production rejects simulation=%s without DB mutation', async (flag) => {
    env.NODE_ENV = 'production'; env.PAYMENT_SIMULATION = flag;
    const next = vi.fn();
    await payOrder(request, {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 503 }));
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('rejects payment by default in development too', async () => {
    env.NODE_ENV = 'development';
    const next = vi.fn();
    await payOrder(request, {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 503 }));
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('allows explicit demo settlement and issues the requested tickets atomically', async () => {
    env.PAYMENT_SIMULATION = 'true';
    const tx = {
      ticketTier: { findUnique: vi.fn().mockResolvedValue({ event: { title: 'Local concert', location: 'Jakarta', ticketTiers: [] } }) },
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'order', user_id: 'owner', tier_id: 'tier', order_code: 'DEMO', quantity: 2, seat_number: null, status: 'PENDING_PAYMENT', expires_at: new Date(Date.now() + 60000) }]),
      ticket: { create: vi.fn().mockResolvedValue({ id: 'ticket' }) },
      order: { update: vi.fn().mockResolvedValue({ id: 'order', status: 'PAID' }) },
    };
    db.$transaction.mockImplementation(async (fn) => fn(tx));
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    await payOrder(request, res as unknown as Response, next);
    expect(next).not.toHaveBeenCalled();
    expect(tx.ticket.create).toHaveBeenCalledTimes(2);
    expect(tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PAID' }) }));
    expect(res.status).toHaveBeenCalledWith(200);
  });
  it.each([['another-user', 'PENDING_PAYMENT', 403], ['owner', 'PAID', 409], ['owner', 'CANCELLED', 409]])('rejects owner=%s status=%s', async (owner, status, code) => {
    env.PAYMENT_SIMULATION = 'true';
    const tx = { $queryRaw: vi.fn().mockResolvedValue([{ user_id: owner, status }]), ticket: { create: vi.fn() } };
    db.$transaction.mockImplementation(async (fn) => fn(tx));
    const next = vi.fn();
    await payOrder(request, {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: code }));
    expect(tx.ticket.create).not.toHaveBeenCalled();
  });
});
