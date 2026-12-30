import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/prisma';
import { env } from '../src/config/env';
import { signAuthToken, AUTH_COOKIE_NAME } from '../src/utils/jwt';
import { releaseExpiredOrders } from '../src/utils/orderExpiry';

async function main() {
  if (env.NODE_ENV !== 'test' || env.PAYMENT_SIMULATION !== 'true' || new URL(env.DATABASE_URL).pathname !== '/tixflow_stage3') throw new Error('Requires isolated tixflow_stage3 database in test simulation mode');
  const runId = randomUUID();
  const user = await prisma.user.create({ data: { name: 'Buyer', email: `${runId}@stage3.test`, passwordHash: 'test-only' } });
  const other = await prisma.user.create({ data: { name: 'Other', email: `${runId}-other@stage3.test`, passwordHash: 'test-only' } });
  const cookie = (u: typeof user) => `${AUTH_COOKIE_NAME}=${signAuthToken({ userId: u.id, email: u.email, role: u.role, sessionVersion: u.sessionVersion })}`;
  const auth = cookie(user);
  const event = await prisma.event.create({ data: { title: 'Local test concert', description: 'Stage3 tests', eventDate: new Date(), location: 'Jakarta', createdBy: user.id } });
  const tier = await prisma.ticketTier.create({ data: { eventId: event.id, name: 'GA', price: 100, totalQuota: 1000, remainingQuota: 1000 } });
  const tier2 = await prisma.ticketTier.create({ data: { eventId: event.id, name: 'VIP', price: 200, totalQuota: 1000, remainingQuota: 1000 } });
  const create = (key: string, quantity = 1, tierId = tier.id, identity = auth) => request(app).post('/api/orders').set('Cookie', identity).set('Idempotency-Key', key).send({ tierId, quantity });
  const pay = (id: string) => request(app).post(`/api/orders/${id}/pay`).set('Cookie', auth).send({ paymentMethod: 'QRIS' });
  const cancel = (id: string) => request(app).post(`/api/orders/${id}/cancel`).set('Cookie', auth);
  assert.equal((await request(app).post('/api/orders').set('Cookie', auth).send({ tierId: tier.id })).status, 400);
  assert.equal((await create('bad key')).status, 400);
  const key = randomUUID();
  const requests = await Promise.all(Array.from({ length: 12 }, () => create(key, 4)));
  assert.equal(requests.filter(r => r.status === 201).length, 1);
  assert.equal(requests.filter(r => r.status === 200).length, 11);
  const order = requests[0].body.data.order;
  assert.ok(requests.every(r => r.body.data.order.id === order.id));
  assert.equal((await prisma.ticketTier.findUniqueOrThrow({ where: { id: tier.id } })).remainingQuota, 996);
  assert.equal((await create(key, 2)).status, 409);
  assert.equal((await create(key, 4, tier2.id)).status, 409);
  assert.equal((await create(key, 1, tier.id, cookie(other))).status, 201);
  assert.equal((await request(app).get(`/api/orders/${order.id}`).set('Cookie', cookie(other))).status, 403);
  assert.deepEqual((await Promise.all([pay(order.id), pay(order.id)])).map(r => r.status).sort(), [200, 409]);
  const loaded = await request(app).get(`/api/orders/${order.id}`).set('Cookie', auth);
  assert.equal(loaded.body.data.order.tickets.length, 4);
  assert.ok(loaded.body.data.order.tickets.every((t: { orderId: string }) => t.orderId === order.id));
  assert.ok(loaded.body.data.order.tickets.some((t: { id: string }) => t.id === loaded.body.data.order.ticket.id));
  assert.equal((await create(key, 4)).body.data.order.status, 'PAID');

  const raceKey = randomUUID();
  const mismatchRace = await Promise.all([create(raceKey, 1), create(raceKey, 2, tier2.id)]);
  assert.deepEqual(mismatchRace.map(r => r.status).sort(), [201, 409]);
  for (const expire of [false, true]) {
    const terminalKey = randomUUID();
    const terminal = (await create(terminalKey)).body.data.order;
    if (expire) {
      await prisma.order.update({ where: { id: terminal.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await releaseExpiredOrders(prisma);
    } else assert.equal((await cancel(terminal.id)).status, 200);
    const replay = await create(terminalKey);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.order.id, terminal.id);
    assert.equal(replay.body.data.order.status, expire ? 'EXPIRED' : 'CANCELLED');
  }

  // Force failure after the first ticket insertion to prove full transaction rollback.
  const rollback = await create(randomUUID(), 4);
  const rollbackId = rollback.body.data.order.id;
  await prisma.$executeRawUnsafe(`CREATE FUNCTION stage3_fail_second_ticket() RETURNS trigger AS $$ BEGIN IF NEW.order_id = '${rollbackId}'::uuid AND EXISTS (SELECT 1 FROM tickets WHERE order_id = NEW.order_id) THEN RAISE EXCEPTION 'injected issuance failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe('CREATE TRIGGER stage3_fail_second_ticket BEFORE INSERT ON tickets FOR EACH ROW EXECUTE FUNCTION stage3_fail_second_ticket()');
  try {
    assert.equal((await pay(rollbackId)).status, 500);
    assert.equal(await prisma.ticket.count({ where: { orderId: rollbackId } }), 0);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: rollbackId } })).status, 'PENDING_PAYMENT');
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER stage3_fail_second_ticket ON tickets');
    await prisma.$executeRawUnsafe('DROP FUNCTION stage3_fail_second_ticket()');
  }
  assert.equal((await pay(rollbackId)).status, 200);
  assert.equal(await prisma.ticket.count({ where: { orderId: rollbackId } }), 4);

  // Mix expired and live orders with overlapping create/pay/cancel/global-sweep requests.
  for (let round = 0; round < 20; round++) {
    const a = (await create(randomUUID(), 2)).body.data.order;
    const b = (await create(randomUUID(), 3, tier2.id)).body.data.order;
    if (round % 2 === 0) await prisma.order.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const results = await Promise.all([pay(a.id), cancel(a.id), pay(b.id), cancel(b.id), create(randomUUID()), create(randomUUID(), 1, tier2.id), releaseExpiredOrders(prisma), releaseExpiredOrders(prisma)]);
    for (const result of results) if (result) assert.ok([200, 201, 409].includes(result.status), `Unexpected HTTP ${result.status}: ${JSON.stringify(result.body)}`);
  }
  for (const t of [tier, tier2]) {
    const current = await prisma.ticketTier.findUniqueOrThrow({ where: { id: t.id } });
    const holds = await prisma.order.aggregate({ where: { tierId: t.id, status: 'PENDING_PAYMENT' }, _sum: { quantity: true } });
    const issued = await prisma.ticket.count({ where: { tierId: t.id, status: { not: 'CANCELLED' } } });
    assert.equal(current.remainingQuota + (holds._sum.quantity ?? 0) + issued, current.totalQuota);
  }
  const paid = await prisma.order.findMany({ where: { tierId: { in: [tier.id, tier2.id] }, status: 'PAID' }, include: { tickets: true } });
  for (const p of paid) assert.equal(p.tickets.length, p.quantity);
  assert.equal(await prisma.ticket.count({ where: { tierId: { in: [tier.id, tier2.id] }, orderId: null } }), 0);
  console.log('PASS: 12 idempotent requests -> one hold; payload/user boundaries; 4 tickets/order; issuance rollback; 20 mixed concurrency rounds; quota invariants and ticket relations intact.');
}
main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
