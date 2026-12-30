# Stage 3: transaction ordering, idempotency and ticket ownership

## Deployment and compatibility

Apply `npx prisma migrate deploy` then regenerate Prisma Client before deploying the updated API. Deploy frontend/API together: `POST /api/orders` now requires an `Idempotency-Key` header containing 8–128 ASCII letters, digits, underscores or hyphens. The frontend supplies UUID keys. Custom clients must also supply and retain a key per purchase intent. No live application database was migrated during this task.

For the same authenticated user, key and normalized payload (tier, uppercase seat or null, quantity with default 1), the API returns the existing order with HTTP 200 and `Idempotency-Replayed: true`. New orders return 201. Reusing a key with a different payload returns 409. Keys are scoped to the user and retained with the order without automatic expiration. Paid, cancelled and expired orders are also replayed; a genuinely new purchase needs a new key. Replay returns the current order representation, not a historical byte-for-byte HTTP response. Validation and rolled-back failures do not consume keys.

The UI keeps uncertain purchase intent keys in sessionStorage per user/payload, with an in-memory fallback when storage is unavailable. It removes the persisted key after a successful response. If browser storage is unavailable, retry across a reload cannot retain that intent; retry in the mounted page retains it.

## Transaction safety

All inventory writes follow event -> tier -> order -> ticket lock order. Order creation first takes a transaction-scoped advisory lock for the user's idempotency key. The database unique index on (user_id, idempotency_key) provides persistent uniqueness. No other operation acquires that advisory lock after inventory locks.

Payment/cancellation locate the immutable tier without locking the order first, then lock event and tier before the order. The expiry sweep processes each tier in a separate transaction in the same order. Expiry uses clock_timestamp() so time is evaluated after waiting for locks.

Transaction callbacks contain database operations only. Confirmed deadlock/serialization conflicts retry at most three total attempts; other failures do not retry. Exhaustion returns 503. Event locking intentionally serializes writes to the same event; throughput optimization must preserve this lock discipline. Tests demonstrate the exercised schedules, not a proof against every future code path or external SQL writer.

## One order, multiple tickets

New tickets carry `order_id`; order responses include `tickets[]`, including GET/list responses after reload. Existing `ticket`/`ticketId` preview fields remain for frontend/API compatibility. All tickets are inserted and the order marked PAID in one transaction. Order deletion is restricted while linked tickets exist.

Migration backfills only the previously recorded first-ticket relationship. Additional historical tickets without a recorded order relationship remain unlinked: reconstructing those from user/tier/timestamps would be ambiguous. Existing tickets remain usable. Manual reconciliation needs trustworthy external evidence. To locate affected paid orders after migration:

```sql
SELECT o.id, o.quantity, COUNT(t.id) AS linked_tickets
FROM orders o LEFT JOIN tickets t ON t.order_id = o.id
WHERE o.status = 'PAID'
GROUP BY o.id, o.quantity
HAVING COUNT(t.id) <> o.quantity;
```

## Verification

- 71 unit/API tests passed; backend and frontend TypeScript checks passed.
- Six migrations applied to isolated PostgreSQL 16 databases; migration fixture verified known legacy relations are linked and unknown relations remain null.
- Stage 3 integration: 12 simultaneous identical intents yield one order/hold; concurrent conflicting payloads yield one creation and one 409; same keys across users stay isolated.
- Four-ticket order is recoverable through GET with all four orderId relations. Concurrent payment issues tickets once.
- Failure injected on the second ticket insert rolls back all tickets and order status; subsequent retry succeeds.
- 20 rounds of mixed create/pay/cancel/expiry operations over two tiers produced only expected success/conflict responses, with quota accounting and paid-order ticket counts intact.
- Stage 2 PostgreSQL regressions passed, including seats and session revocation.
- Existing concurrency suite passed: ten contenders for one quota -> one order; concurrent payment -> one ticket; two scans -> one check-in.

Run `npm run test:stage3` against an isolated migrated database named `tixflow_stage3`, with `NODE_ENV=test`, `PAYMENT_SIMULATION=true`, and a test JWT secret. The script creates test fixtures and intentionally logs one injected database error while verifying rollback. Never run it against application data.
