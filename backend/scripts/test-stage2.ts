import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/prisma';
import { env } from '../src/config/env';
import { signAuthToken, AUTH_COOKIE_NAME } from '../src/utils/jwt';

async function main() {
  if (env.NODE_ENV !== 'test' || new URL(env.DATABASE_URL).pathname !== '/tixflow_stage2') {
    throw new Error('Requires isolated tixflow_stage2 database and NODE_ENV=test');
  }
  const admin = await prisma.user.create({ data: { name: 'Admin', email: 'admin@stage2.test', passwordHash: 'test-only', role: 'PANITIA' } });
  const buyer = await prisma.user.create({ data: { name: 'Buyer', email: 'buyer@stage2.test', passwordHash: 'test-only' } });
  const cookie = (user: typeof admin) => `${AUTH_COOKIE_NAME}=${signAuthToken({ userId: user.id, email: user.email, role: user.role, sessionVersion: user.sessionVersion })}`;
  const adminCookie = cookie(admin), buyerCookie = cookie(buyer);
  const event = await prisma.event.create({ data: { title: 'Test World Tour', description: 'Integration test', eventDate: new Date(), location: 'GBK', createdBy: admin.id } });
  const tiers = [];
  for (let i = 0; i < 3; i++) tiers.push(await prisma.ticketTier.create({ data: { eventId: event.id, name: `Tier ${i}`, price: 300 - i * 100, totalQuota: 25, remainingQuota: 25 } }));
  const tierId = tiers[0].id;
  const create = (body: object) => request(app).post('/api/orders').set('Cookie', buyerCookie).set('Idempotency-Key', randomUUID()).send({ tierId, ...body });
  for (const body of [{}, { seatNumber: 'FAKE-01' }, { seatNumber: 'V1-999' }, { seatNumber: 'Z1-01' }, { seatNumber: 'V1-01', quantity: 2 }]) {
    assert.equal((await create(body)).status, 400);
  }
  assert.equal(await prisma.order.count(), 0);
  assert.equal((await prisma.ticketTier.findUniqueOrThrow({ where: { id: tierId } })).remainingQuota, 25);
  const attempts = await Promise.all([create({ seatNumber: ' v1-01 ' }), create({ seatNumber: 'V1-01' })]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [201, 409]);
  const order = attempts.find(r => r.status === 201)!.body.data.order;
  assert.equal((await prisma.ticketTier.findUniqueOrThrow({ where: { id: tierId } })).remainingQuota, 24);
  const addTier = await request(app).post(`/api/events/${event.id}/tiers`).set('Cookie', adminCookie).send({ name: 'New tier', price: 999, totalQuota: 10 });
  assert.equal(addTier.status, 409);
  const pay = () => request(app).post(`/api/orders/${order.id}/pay`).set('Cookie', buyerCookie).send({ paymentMethod: 'QRIS' });
  assert.deepEqual((await Promise.all([pay(), pay()])).map(r => r.status).sort(), [200, 409]);
  assert.equal(await prisma.ticket.count(), 1);
  const next = await create({ seatNumber: 'V1-02' });
  assert.equal(next.status, 201);
  assert.equal((await request(app).post(`/api/orders/${next.body.data.order.id}/cancel`).set('Cookie', buyerCookie)).status, 200);
  assert.equal((await prisma.ticketTier.findUniqueOrThrow({ where: { id: tierId } })).remainingQuota, 24);
  // A legacy invalid pending order must not turn into a valid ticket.
  await prisma.order.update({ where: { id: next.body.data.order.id }, data: { status: 'PENDING_PAYMENT', seatNumber: 'FAKE-01' } });
  assert.equal((await request(app).post(`/api/orders/${next.body.data.order.id}/pay`).set('Cookie', buyerCookie).send({ paymentMethod: 'QRIS' })).status, 400);
  assert.equal(await prisma.ticket.count(), 1);
  // Database trigger invalidates old tokens even after restoring the original role.
  await prisma.user.update({ where: { id: admin.id }, data: { role: 'PARTICIPANT' } });
  await prisma.user.update({ where: { id: admin.id }, data: { role: 'PANITIA' } });
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', adminCookie)).status, 401);
  const refreshedAdmin = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
  assert.equal(refreshedAdmin.sessionVersion, 2);
  const renewed = cookie(refreshedAdmin);
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', renewed)).status, 200);
  await prisma.user.update({ where: { id: admin.id }, data: { passwordHash: 'changed-test-password' } });
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', renewed)).status, 401);
  assert.equal((await request(app).post('/api/auth/logout').set('Cookie', buyerCookie)).status, 200);
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', buyerCookie)).status, 401);
  console.log('PASS: inventory rejection, concurrent holds/settlement, cancellation, frozen layout, legacy orders, role/password trigger and logout revocation (PostgreSQL).');
}
main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
