# Midtrans Snap Sandbox & Vercel/Render/Neon Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate server-verified Midtrans Snap Sandbox payments (including atomic free-tier handling and single-path idempotent webhook/sync settlement) and prepare the repository for live deployment on Vercel (frontend) + Render (backend) + Neon (PostgreSQL 16).

**Architecture:** The Express backend initiates Midtrans Snap tokens aligned to each order's 10-minute hold (`order.expiresAt`) and funnels both `POST /api/webhooks/midtrans` (mounted before `productionOrigin` and verified with SHA-512 `timingSafeEqual`) and `POST /api/orders/:id/sync` into one idempotent transactional reconciler (`event → tier → order → ticket` lock order). Free tiers (`price === 0`) settle atomically inside `POST /api/orders` with authentication, per-user-per-event caps, and dedicated rate limiting, while Next.js rewrites proxy `/api/:path*` same-origin on Vercel so `SameSite=Lax; Secure` cookies and `productionOrigin` work cleanly against Render.

**Tech Stack:** TypeScript, Express, Prisma ORM, PostgreSQL 16, Zod, Vitest, Supertest, Node 22 native `fetch` & `crypto`, Next.js 15 App Router, React 19, Tailwind CSS v3.

**Spec:** [docs/superpowers/specs/2026-12-30-midtrans-snap-deploy-design.md](../specs/2026-12-30-midtrans-snap-deploy-design.md)

## Global Constraints

- Preserve all Stage 1–4 security invariants: `POST /api/tickets/book` stays `410`, `POST /api/orders` requires `Idempotency-Key`, `POST /api/orders/:id/pay` stays `503` in production and by default, seat validation (`seatInventory.ts`), session revocation (`sessionVersion`), `Event.createdBy` promoter scoping, and all 102 existing backend unit tests must continue to pass.
- Universal write lock order stays `event → tier → order → ticket` inside `transactionWithRetry`; external network calls to Midtrans must NEVER execute while holding PostgreSQL row locks.
- Never log `MIDTRANS_SERVER_KEY`, `JWT_SECRET`, or `DATABASE_URL` in validation errors or HTTP error responses.
- Preserve Warm Obsidian Dark / Warm Cream Light semantic color tokens (no legacy cool-navy hexes, no Tailwind `dark:` prefixes, no `bg-[var(--token)]/XX` opacity slashes) and keep QR quiet zones + official bank/e-wallet SVG logo pills locked to pure `#FFFFFF` (`bg-white`).
- Keep `backend` dependency-light: use Node 22 built-in `fetch` with `AbortSignal.timeout(10_000)` and `node:crypto` (no Midtrans SDK package).
- All edited/created text files must be valid UTF-8 with zero replacement characters (`\uFFFD`).

## Review Focus

- **Malformed webhook JSON fields (`signature_key` non-string/wrong length/non-hex, `gross_amount` number or non-`.00` decimal):** Must cleanly return `401` / `400` without throwing uncaught `TypeError` in `Buffer.from` or `timingSafeEqual` (pinned in Tasks 3 & 6).
- **Snap initiation on free (`totalAmount === 0`) or already-`PAID` order:** Must return `409` locally without ever calling Midtrans API (pinned in Task 6).
- **Midtrans Status API returns `status_code: '404'` during `/sync` after `order.expiresAt` elapsed:** Must sweep the tier atomically so the order transitions to `EXPIRED` and restores quota rather than staying stuck in `PENDING_PAYMENT` (pinned in Task 6).
- **Concurrent double-click on `POST /api/orders/:id/snap-token` before `snapToken` is persisted:** In-process per-order coalescing ensures Midtrans Snap API is invoked once and both callers receive the same token (pinned in Task 6).
- **Idempotent retry of a free-tier `POST /api/orders` when user already hit the 2-ticket cap:** Because idempotency lookup runs before the cap check, retrying with the same `Idempotency-Key` must replay `200 OK` (`Idempotency-Replayed: true`) instead of falsely returning `409` (pinned in Task 5).

---

## File Structure

| Action | Path | Responsibility |
| :--- | :--- | :--- |
| Modify | `backend/src/config/envSchema.ts` | Add `PAYMENT_PROVIDER`, `MIDTRANS_IS_PRODUCTION`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `TRUST_PROXY_HOPS` (`1–2`, mutually exclusive with `TRUST_PROXY_CIDRS`) |
| Modify | `backend/src/app.ts` | Apply `TRUST_PROXY_HOPS` / `TRUST_PROXY_CIDRS` to `trust proxy`; mount `POST /api/webhooks/midtrans` before `productionOrigin` |
| Modify | `backend/.env.example`, `.env.production.example` | Document Midtrans & `TRUST_PROXY_HOPS` variables |
| Modify | `backend/prisma/schema.prisma` | Add 6 Midtrans/reconciliation columns on `Order` |
| Create | `backend/prisma/migrations/20261230020000_add_midtrans_snap_fields/migration.sql` | Additive SQL migration + partial unique index on `provider_transaction_id` |
| Create | `backend/src/services/midtrans.ts` | Midtrans Snap/Status/Cancel `fetch` client, expiry alignment (`>= 20s`), SHA-512 `timingSafeEqual` verifier, strict `.00` `gross_amount` parser, payment-type mapper |
| Create | `backend/src/services/orderSettlement.ts` | Single atomic, idempotent `reconcileOrderFromProvider` shared by webhook & fallback sync |
| Modify | `backend/src/schemas/event.schema.ts` | Allow `price === 0` or `price >= 1000` (reject `< 0` and `1..999`) |
| Modify | `backend/src/controllers/order.controller.ts` | Server-only pricing guard (`price >= 0`), atomic free-tier issuance (capped at 2/user/event), `createOrderSnapToken`, `syncOrderStatus`, best-effort Midtrans cancel on `cancelOrder` |
| Modify | `backend/src/routes/order.routes.ts` | Add order-creation rate limiter (15 req / 15 min) and routes `POST /:id/snap-token`, `POST /:id/sync` |
| Create | `backend/src/controllers/webhook.controller.ts` | Handle `POST /api/webhooks/midtrans` (signature verification → `reconcileOrderFromProvider`) |
| Create | `backend/src/routes/webhook.routes.ts` | Dedicated webhook router + rate limiter (120 req/min) |
| Modify | `backend/src/docs/swagger.ts` | Document `/api/orders/{id}/snap-token`, `/api/orders/{id}/sync`, `/api/webhooks/midtrans`, and tier price rules |
| Create | `backend/tests/midtrans-service.test.ts` | Unit tests for signature, `gross_amount`, expiry alignment, and Midtrans HTTP client |
| Create | `backend/tests/order-settlement.test.ts` | Unit tests for `reconcileOrderFromProvider` state machine & idempotency |
| Create | `backend/tests/midtrans-routes.test.ts` | Supertest API tests for Snap token, sync, webhook (before `productionOrigin`), and free-tier issuance/caps |
| Modify | `backend/tests/production-config.test.ts` | Add tests for `PAYMENT_PROVIDER=midtrans` key requirements & `TRUST_PROXY_HOPS` |
| Modify | `frontend/next.config.ts`, `frontend/Dockerfile` | Conditional `output: 'standalone'` (`DOCKER_BUILD=true`), `/api/:path*` rewrite proxy via `BACKEND_API_URL`, `same-origin` support |
| Modify | `frontend/src/lib/api.ts`, `frontend/src/types/api.ts` | `same-origin` API base support, `ordersApi.createSnapToken`, `ordersApi.sync`, remove dead `ticketsApi.book`, extend `OrderItem` |
| Modify | `frontend/src/app/checkout/[orderId]/page.tsx` | Midtrans Snap popup integration, dynamic `snap.js` loader, `00:00` sync-before-load, manual sync button, multi-ticket QR display |
| Modify | `frontend/src/app/admin/dashboard/page.tsx` | Client-side validation `price === 0 || price >= 1000` in `handleCreateTier` |
| Modify/Delete | `.gitignore`, `README.md`, root `package*.json`, 13 unused legacy images | Repo hygiene & synced deploy/Midtrans documentation |

---

### Task 1: Environment Schema & Reverse-Proxy Trust (`TRUST_PROXY_HOPS` + Midtrans Config)

**Files:**
- Modify: `backend/src/config/envSchema.ts:15-55`
- Modify: `backend/src/app.ts:16-18`
- Modify: `backend/.env.example`
- Modify: `.env.production.example`
- Test: `backend/tests/production-config.test.ts`

**Interfaces:**
- Produces:
  - `env.PAYMENT_PROVIDER`: `'none' | 'midtrans'` (default `'none'`)
  - `env.MIDTRANS_IS_PRODUCTION`: `'true' | 'false'` (default `'false'`)
  - `env.MIDTRANS_SERVER_KEY`: `string | undefined`
  - `env.MIDTRANS_CLIENT_KEY`: `string | undefined`
  - `env.TRUST_PROXY_HOPS`: `number | undefined` (`1` or `2` only)

- [ ] **Step 1: Write failing tests in `backend/tests/production-config.test.ts`**

Add tests covering:
- `PAYMENT_PROVIDER='midtrans'` without `MIDTRANS_SERVER_KEY` or `MIDTRANS_CLIENT_KEY` throws (and error text never contains any passed key value).
- `PAYMENT_PROVIDER='midtrans'` with valid `MIDTRANS_SERVER_KEY` & `MIDTRANS_CLIENT_KEY` passes in both `development` and `production` (`MIDTRANS_IS_PRODUCTION` defaults to `'false'`).
- `TRUST_PROXY_HOPS='1'` and `'2'` parse to numbers `1` and `2`; `'0'`, `'3'`, `'true'`, `'abc'` throw; setting both `TRUST_PROXY_HOPS` and `TRUST_PROXY_CIDRS` throws.

- [ ] **Step 2: Run test to verify failure**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/production-config.test.ts`
Expected: FAIL because new env fields are not parsed/validated yet.

- [ ] **Step 3: Implement schema updates in `backend/src/config/envSchema.ts`, wire `trust proxy` in `backend/src/app.ts`, and update `.env.example` & `.env.production.example`**

In `envSchema.ts`:
- Add `PAYMENT_PROVIDER: z.enum(['none', 'midtrans']).default('none')`, `MIDTRANS_IS_PRODUCTION: z.enum(['true', 'false']).default('false')`, `MIDTRANS_SERVER_KEY: z.string().trim().optional()`, `MIDTRANS_CLIENT_KEY: z.string().trim().optional()`, `TRUST_PROXY_HOPS: z.preprocess(v => (v === '' || v === undefined ? undefined : Number(v)), z.number().int().min(1).max(2).optional())`.
- In `superRefine`:
  - Reject when `TRUST_PROXY_HOPS !== undefined && config.TRUST_PROXY_CIDRS.length > 0`.
  - When `config.PAYMENT_PROVIDER === 'midtrans'`, require non-empty `MIDTRANS_SERVER_KEY` (>= 10 chars) and `MIDTRANS_CLIENT_KEY` (>= 10 chars) — in any `NODE_ENV` (both dev & prod).
  - Keep every existing `NODE_ENV === 'production'` check untouched.
In `app.ts`:
- Set `app.set('trust proxy', env.TRUST_PROXY_HOPS ?? (env.TRUST_PROXY_CIDRS.length > 0 ? env.TRUST_PROXY_CIDRS : false))`.
In `backend/.env.example` and `.env.production.example`:
- Document `PAYMENT_PROVIDER`, `MIDTRANS_IS_PRODUCTION`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, and `TRUST_PROXY_HOPS`.

- [ ] **Step 4: Run tests to verify pass**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/production-config.test.ts`
Expected: PASS (all existing 26 + new tests pass).

- [ ] **Step 5: Commit**

```bash
git add backend/src/config/envSchema.ts backend/src/app.ts backend/.env.example .env.production.example backend/tests/production-config.test.ts
git commit -m "feat(backend): add Midtrans env config and bounded TRUST_PROXY_HOPS"
```

---

### Task 2: Prisma Schema & Additive Migration for Midtrans Snap Fields

**Files:**
- Modify: `backend/prisma/schema.prisma:100-133`
- Create: `backend/prisma/migrations/20261230020000_add_midtrans_snap_fields/migration.sql`

**Interfaces:**
- Produces on Prisma `Order` model:
  - `snapToken: string | null` (`snap_token VARCHAR(255)`)
  - `snapRedirectUrl: string | null` (`snap_redirect_url TEXT`)
  - `providerTransactionId: string | null` (`provider_transaction_id VARCHAR(128)`, partial unique index `WHERE provider_transaction_id IS NOT NULL`)
  - `providerStatus: string | null` (`provider_status VARCHAR(32)`)
  - `providerPaymentType: string | null` (`provider_payment_type VARCHAR(64)`)
  - `reconciliationNote: string | null` (`reconciliation_note TEXT`)

- [ ] **Step 1: Update `Order` model in `backend/prisma/schema.prisma`**

Add the 6 optional columns with `@map(...)` and `@db.*` annotations, keeping all existing relations (`ticket`, `tickets`, `idempotencyKey`) intact.

- [ ] **Step 2: Create `backend/prisma/migrations/20261230020000_add_midtrans_snap_fields/migration.sql`**

Additive `ALTER TABLE orders ADD COLUMN ...` for all 6 columns plus `CREATE UNIQUE INDEX orders_provider_transaction_id_unique ON orders(provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;`.

- [ ] **Step 3: Regenerate Prisma Client and verify backend typecheck & tests**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx prisma generate; npm run typecheck; npm test`
Expected: `prisma generate` succeeds, `typecheck` exit 0, all existing tests pass.

- [ ] **Step 4: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations/20261230020000_add_midtrans_snap_fields/migration.sql
git commit -m "feat(db): add Midtrans Snap and provider reconciliation columns on orders"
```

---

### Task 3: Midtrans Client & Crypto/Monetary Verification Service

**Files:**
- Create: `backend/src/services/midtrans.ts`
- Test: `backend/tests/midtrans-service.test.ts`

**Interfaces:**
- Consumes: `env` (`MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`)
- Produces:
  - `getMidtransUrls(isProduction: boolean): { snapApiUrl: string; coreApiUrl: string; snapJsUrl: string }`
  - `formatMidtransTimestamp(date: Date): string` (outputs `YYYY-MM-DD HH:mm:ss +0700`)
  - `computeSnapExpiry(expiresAt: Date, now?: Date): { remainingSeconds: number; expiry: { start_time: string; unit: 'seconds'; duration: number }; page_expiry: { duration: number; unit: 'minutes' } }` (throws `AppError(409, ...)` if `< 20` seconds)
  - `verifyMidtransSignature(params: { orderId: unknown; statusCode: unknown; grossAmountRaw: unknown; signatureKey: unknown }, serverKey: string): boolean`
  - `parseMidtransGrossAmount(raw: unknown): number | null`
  - `mapMidtransPaymentMethod(paymentType?: string | null, vaBank?: string | null): PaymentMethod | null`
  - `extractMidtransPaymentRef(payload: MidtransStatusPayload): string | null`
  - `createMidtransSnapTransaction(input: CreateSnapInput): Promise<{ token: string; redirectUrl: string }>`
  - `getMidtransTransactionStatus(orderCode: string): Promise<{ found: true; payload: MidtransStatusPayload } | { found: false }>`
  - `cancelMidtransTransaction(orderCode: string): Promise<void>`

- [ ] **Step 1: Write failing tests in `backend/tests/midtrans-service.test.ts`**

Test assertions:
- `verifyMidtransSignature`: valid SHA-512 over `orderId + statusCode + "256000.00" + serverKey` returns `true` (case-insensitive hex); tampered amount, wrong server key, wrong length, non-hex 128-char string, `null`, `undefined`, and number `grossAmountRaw` all return `false` without throwing.
- `parseMidtransGrossAmount`: `"256000.00"` → `256000`, `"256000"` → `256000`, `256000` → `256000`; `"256000.50"`, `"-100.00"`, `"256000.000"`, `" 256000.00"`, `"1e5"`, `""`, `null` → `null`.
- `computeSnapExpiry`: `expiresAt = now + 420s` → `expiry.unit === 'seconds'`, `expiry.duration === 420`, `page_expiry.duration === 7`; `expiresAt = now + 90s` → `expiry.duration === 90`, `page_expiry.duration === 5` (Midtrans minimum); `expiresAt = now + 19s` or `<= now` → throws `AppError(409)`.
- `mapMidtransPaymentMethod`: `'qris'` → `'QRIS'`, `('bank_transfer', 'bca')` → `'VA_BCA'`, `('bank_transfer', 'bni')` → `'VA_BNI'`, `'echannel'` → `'VA_MANDIRI'`, `'gopay'` → `'GOPAY'`, `'credit_card'` → `null`.
- `createMidtransSnapTransaction`: with `vi.stubGlobal('fetch', ...)`, verifies Basic Auth header, `sum(item_details) === transaction_details.gross_amount`, item name `<= 50` chars, and returns `{ token, redirectUrl }`.
- `getMidtransTransactionStatus`: HTTP `404` or Midtrans body `status_code: '404'` returns `{ found: false }`; `200` with status returns `{ found: true, payload }`.

- [ ] **Step 2: Run test to verify failure**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/midtrans-service.test.ts`
Expected: FAIL (`Cannot find module '../src/services/midtrans'`).

- [ ] **Step 3: Implement `backend/src/services/midtrans.ts`**

Implement all exported functions using Node 22 `fetch` with `AbortSignal.timeout(10_000)` and `crypto.timingSafeEqual` (checking `typeof` + `/^[0-9a-f]{128}$/` + `expectedBuf.length === receivedBuf.length` before `timingSafeEqual`). Ensure `MIDTRANS_SERVER_KEY` is never included in thrown error messages.

- [ ] **Step 4: Run test to verify pass**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/midtrans-service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/midtrans.ts backend/tests/midtrans-service.test.ts
git commit -m "feat(backend): add Midtrans Snap client, signature verifier, and amount parser"
```

---

### Task 4: Single Atomic Idempotent Settlement Engine (`orderSettlement.ts`)

**Files:**
- Create: `backend/src/services/orderSettlement.ts`
- Test: `backend/tests/order-settlement.test.ts`

**Interfaces:**
- Consumes: `lockOrderInventory`, `transactionWithRetry` from `../utils/transactions`, `validateSeat` from `../utils/seatInventory`, `parseMidtransGrossAmount`, `mapMidtransPaymentMethod` from `./midtrans`
- Produces:
  - `export interface ProviderSettlementInput { orderCode: string; transactionId?: string | null; transactionStatus: string; fraudStatus?: string | null; paymentType?: string | null; vaBank?: string | null; paymentRef?: string | null; grossAmountRaw: unknown; currency?: string | null; source: 'webhook' | 'sync' }`
  - `export type ReconcileOutcome = 'not_found' | 'already_paid' | 'paid' | 'pending' | 'released' | 'late_settlement_flagged' | 'ignored'`
  - `export async function reconcileOrderFromProvider(db: PrismaClient, input: ProviderSettlementInput): Promise<{ outcome: ReconcileOutcome; order?: unknown; tickets?: unknown[] }>`

- [ ] **Step 1: Write failing tests in `backend/tests/order-settlement.test.ts`**

Test assertions with mocked Prisma:
- `settlement` and `capture + accept` on `PENDING_PAYMENT` acquire `lockOrderInventory` → `FOR UPDATE` on order, call `validateSeat`, create `order.quantity` tickets with `orderId`, update order to `PAID` with `ticketId: created[0].id`, and return `outcome: 'paid'`.
- `settlement` on a `PENDING_PAYMENT` order whose `expiresAt` is already in the past STILL issues tickets (quota/seat is still held under lock).
- Duplicate `settlement` (e.g., webhook after sync or duplicate webhook) when `order.status === 'PAID'` returns `outcome: 'already_paid'` and creates **0** new tickets.
- Defense-in-depth: if `order.status === 'PENDING_PAYMENT'` but `tickets` with `orderId` already exist, does not insert duplicates.
- `pending`, `capture + challenge`, and `deny` keep `order.status === 'PENDING_PAYMENT'`, record `providerStatus`, create **0** tickets, and do **not** increment `remaining_quota`.
- `expire` transitions `PENDING_PAYMENT -> EXPIRED` and restores `remaining_quota` once; `cancel` transitions `PENDING_PAYMENT -> CANCELLED` and restores `remaining_quota` once; repeat `expire`/`cancel` on already-terminal order returns `ignored` without incrementing quota again.
- Late `settlement` on `EXPIRED` or `CANCELLED` order creates **0** tickets, updates `reconciliationNote` + `providerStatus` + `providerTransactionId`, and returns `outcome: 'late_settlement_flagged'`.
- `grossAmountRaw` mismatch (`"255000.00"` vs `totalAmount: 256000`) or non-`IDR` currency throws `AppError(400)` without mutating order/tickets/quota.

- [ ] **Step 2: Run test to verify failure**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/order-settlement.test.ts`
Expected: FAIL (`Cannot find module '../src/services/orderSettlement'`).

- [ ] **Step 3: Implement `backend/src/services/orderSettlement.ts`**

Implement `reconcileOrderFromProvider` strictly following the spec Section 4.5 state machine inside `transactionWithRetry` with `lockOrderInventory(tx, found.id)` before locking `orders FOR UPDATE`. Export `orderInclude` cleanly (shared with `order.controller.ts` so order response shapes stay identical).

- [ ] **Step 4: Run test to verify pass**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/order-settlement.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/orderSettlement.ts backend/tests/order-settlement.test.ts
git commit -m "feat(backend): add unified atomic idempotent order settlement engine"
```

---

### Task 5: Tier Price Validation (`0` or `>= 1000`), Free-Tier Atomic Issuance & Rate Limiter

**Files:**
- Modify: `backend/src/schemas/event.schema.ts:36-46`
- Modify: `backend/src/controllers/order.controller.ts:75-220`
- Modify: `backend/src/routes/order.routes.ts:1-35`
- Test: `backend/tests/midtrans-routes.test.ts` (initial free-tier & tier price suite)

**Interfaces:**
- Produces:
  - `MAX_FREE_TICKETS_PER_USER_PER_EVENT = 2` (exported constant in `order.controller.ts`)
  - `createTierSchema` accepts `price === 0` or integer `price >= 1000`
  - `POST /api/orders` behind `orderCreateRateLimiter` (15 req / 15 min, skipped when `env.NODE_ENV === 'test'`); free orders (`tierRow.price === 0 && totalAmount === 0`) return `201` with `order.status === 'PAID'`, `paymentRef: 'FREE-' + orderCode`, `providerStatus: 'free_issuance'`, and `order.tickets` populated atomically.

- [ ] **Step 1: Write failing tests in `backend/tests/midtrans-routes.test.ts` (and check existing `phase2.test.ts` / `event-access.test.ts` for any `price: 100` mock fixtures!)**

*(Note: `event-access.test.ts` sends `price: 100` and `phase2.test.ts` may send `price < 1000` — inspect and update those test fixtures to `price: 1000` or `price: 10000` if they test non-price behavior so existing tests reflect the new Midtrans minimum!)*
Add tests for:
- `POST /api/events/:id/tiers`: accepts `price: 0` and `price: 1000`; rejects `price: -1` and `price: 500` with `400`.
- `POST /api/orders` on `price: 0` tier: requires auth (`401` unauthenticated); computes `amount = 0, adminFee = 0, totalAmount = 0` from DB row (rejects negative DB price); creates `PAID` order + `qty` `VALID` tickets atomically; rejects `existingFreeTickets + qty > 2` with `409`; **retrying with the same `Idempotency-Key` when user is already at cap (`2`) replays `200 OK` (`Idempotency-Replayed: true`) instead of `409`**.

- [ ] **Step 2: Run test to verify failure**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/midtrans-routes.test.ts`
Expected: FAIL on sub-minimum price acceptance and free-tier `PENDING_PAYMENT` instead of `PAID`.

- [ ] **Step 3: Implement changes in `event.schema.ts`, `order.controller.ts`, and `order.routes.ts`**

- In `event.schema.ts`: refine `price` with `.refine(v => v === 0 || v >= 1000, 'Harga harus 0 (Gratis) atau minimal Rp 1.000')`.
- In `order.controller.ts`:
  - Check `if (tierRow.price < 0) throw new AppError(400, 'Harga kategori tidak valid')`.
  - When `tierRow.price === 0`: enforce `existingFreeTickets + qty <= MAX_FREE_TICKETS_PER_USER_PER_EVENT` (`409` if exceeded) inside the `event -> tier` lock; create `Order` as `PAID` + `qty` `VALID` tickets with `orderId` inside the same transaction (setting `ticketId: createdTickets[0].id`, `paymentRef: 'FREE-' + orderCode`, `providerStatus: 'free_issuance'`, `paidAt: now`).
  - Keep idempotency check at the top of the transaction so retries at cap always replay `200`.
- In `order.routes.ts`: attach `orderCreateRateLimiter` (`rateLimit({ windowMs: 15 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, skip: () => env.NODE_ENV === 'test' })`) on `POST /`.
- Update any existing unit test fixture (`event-access.test.ts` / `phase2.test.ts`) that used `price: 100` for generic tier-creation tests to `price: 10000`.

- [ ] **Step 4: Run full backend test suite**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npm test`
Expected: PASS (all existing + new tests pass).

- [ ] **Step 5: Commit**

```bash
git add backend/src/schemas/event.schema.ts backend/src/controllers/order.controller.ts backend/src/routes/order.routes.ts backend/tests/midtrans-routes.test.ts backend/tests/event-access.test.ts backend/tests/phase2.test.ts
git commit -m "feat(backend): enforce tier price minimum and atomic capped free-tier issuance"
```

---

### Task 6: Snap Initiation, Fallback Sync, Midtrans Webhook Route & Swagger Sync

**Files:**
- Modify: `backend/src/controllers/order.controller.ts` (add `createOrderSnapToken`, `syncOrderStatus`, update `cancelOrder` best-effort Midtrans cancel)
- Modify: `backend/src/routes/order.routes.ts` (add `POST /:id/snap-token`, `POST /:id/sync`)
- Create: `backend/src/controllers/webhook.controller.ts`
- Create: `backend/src/routes/webhook.routes.ts`
- Modify: `backend/src/app.ts` (mount `/api/webhooks` before `productionOrigin`)
- Modify: `backend/src/docs/swagger.ts`
- Test: `backend/tests/midtrans-routes.test.ts`

**Interfaces:**
- Consumes: `midtrans.ts` (`createMidtransSnapTransaction`, `getMidtransTransactionStatus`, `cancelMidtransTransaction`, `computeSnapExpiry`, `verifyMidtransSignature`, `extractMidtransPaymentRef`, `getMidtransUrls`), `orderSettlement.ts` (`reconcileOrderFromProvider`)
- Produces HTTP endpoints:
  - `POST /api/orders/:id/snap-token` → `200 { status: 'success', data: { snapToken, snapRedirectUrl, clientKey, snapJsUrl, expiresAt } }`
  - `POST /api/orders/:id/sync` → `200 { status: 'success', data: { order, tickets, outcome } }`
  - `POST /api/webhooks/midtrans` → `200 { status: 'success', data: { outcome } }` (`401` on invalid signature, `503` if `PAYMENT_PROVIDER !== 'midtrans'`)

- [ ] **Step 1: Extend `backend/tests/midtrans-routes.test.ts` with failing API tests**

Test assertions:
- `POST /api/orders/:id/snap-token`:
  - Returns `503` when `PAYMENT_PROVIDER === 'none'`.
  - Returns `409` on `PAID` / `EXPIRED` / `totalAmount === 0` order without calling Midtrans.
  - Returns `409` when `< 20` seconds remain on `expiresAt` without calling Midtrans.
  - Calls Midtrans once, persists `snapToken` & `snapRedirectUrl`, returns `{ snapToken, snapRedirectUrl, clientKey, snapJsUrl, expiresAt }`.
  - Reuses cached `snapToken` on second call without calling Midtrans.
  - Two concurrent clicks before `snapToken` exists coalesce into **1** Midtrans fetch call and both return `200` with the same token.
- `POST /api/orders/:id/sync`:
  - Does NOT call `releaseExpiredOrders` before fetching Midtrans status.
  - When Midtrans returns `status_code: '404'` and `expiresAt > now`, returns `200` `PENDING_PAYMENT`.
  - When Midtrans returns `status_code: '404'` and `expiresAt <= now`, sweeps tier atomically and returns `EXPIRED` order.
  - When Midtrans returns `settlement`, settles via `reconcileOrderFromProvider` and returns `PAID` order + `tickets[]`.
- `POST /api/webhooks/midtrans`:
  - In `NODE_ENV='production'` WITHOUT an `Origin` header, **is NOT blocked by `productionOrigin`** (valid signature returns `200`, invalid signature returns `401`), while `POST /api/orders/:id/snap-token` without `Origin` is still blocked with `403`.
  - Valid signature on unknown `order_id` returns `200` (`outcome: 'not_found'`).
  - Malformed body (`signature_key: null`, `gross_amount: 12345`) returns `401` without `500`.

- [ ] **Step 2: Run test to verify failure**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npx vitest run tests/midtrans-routes.test.ts`
Expected: FAIL (`404` on unmounted endpoints).

- [ ] **Step 3: Implement `webhook.controller.ts`, `webhook.routes.ts`, new handlers in `order.controller.ts`, route wiring in `order.routes.ts` & `app.ts`, and OpenAPI docs in `swagger.ts`**

Key details:
- In `app.ts`: mount `app.use('/api/webhooks', webhookRoutes)` **before** `app.use('/api', globalRateLimiter, productionOrigin)`.
- In `webhook.routes.ts`: attach dedicated `rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, skip: () => env.NODE_ENV === 'test' })`.
- In `order.controller.ts`:
  - `createOrderSnapToken`: use an in-process `Map<string, Promise<SnapTokenResult>>` (`inFlightSnapTokens`) cleaned up in `finally` to coalesce simultaneous double-clicks per `orderId`, call Midtrans outside any DB transaction, and persist via conditional `updateMany({ where: { id, status: 'PENDING_PAYMENT', snapToken: null } })`.
  - `syncOrderStatus`: never call `releaseExpiredOrders` before Midtrans status lookup; on `{ found: false }` with `order.expiresAt <= new Date()`, call `transactionWithRetry` + `lockTierInventory` + `expireLockedTier` and re-fetch order.
  - `cancelOrder`: after DB commit succeeds, if `order.snapToken && env.PAYMENT_PROVIDER === 'midtrans'`, invoke `cancelMidtransTransaction(order.orderCode).catch(() => undefined)`.
- Update `backend/src/docs/swagger.ts` with `POST /api/orders/{id}/snap-token`, `POST /api/orders/{id}/sync`, `POST /api/webhooks/midtrans`, and updated `CreateTierRequest` price rule.

- [ ] **Step 4: Run full backend test suite and build**

Run: `Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"; npm run typecheck; npm test; npm run build`
Expected: exit 0 on `typecheck`, `test` (all 8+ suites pass), and `build`.

- [ ] **Step 5: Commit**

```bash
git add backend/src/controllers/order.controller.ts backend/src/routes/order.routes.ts backend/src/controllers/webhook.controller.ts backend/src/routes/webhook.routes.ts backend/src/app.ts backend/src/docs/swagger.ts backend/tests/midtrans-routes.test.ts
git commit -m "feat(backend): add Midtrans Snap token, fallback sync, and verified webhook routes"
```

---

### Task 7: Frontend Midtrans Snap Checkout, Same-Origin Proxy & Admin Tier Validation

**Files:**
- Modify: `frontend/next.config.ts`
- Modify: `frontend/Dockerfile`
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/app/checkout/[orderId]/page.tsx`
- Modify: `frontend/src/app/admin/dashboard/page.tsx:456-485`

**Interfaces:**
- Consumes: `POST /api/orders/:id/snap-token`, `POST /api/orders/:id/sync`
- Produces:
  - `API_BASE_URL`: `''` when `NEXT_PUBLIC_API_URL === 'same-origin'`, otherwise `NEXT_PUBLIC_API_URL || 'http://localhost:4000'`
  - `ordersApi.createSnapToken(orderId: string): Promise<SnapTokenResponse>`
  - `ordersApi.sync(orderId: string): Promise<{ order: OrderItem; tickets: TicketItem[]; outcome: string }>`
  - Next.js `rewrites()` proxying `/api/:path*` → `${BACKEND_API_URL}/api/:path*` when `BACKEND_API_URL` is set.

- [ ] **Step 1: Update `frontend/next.config.ts`, `frontend/Dockerfile`, `frontend/src/types/api.ts`, and `frontend/src/lib/api.ts`**

- `next.config.ts`: `output: process.env.DOCKER_BUILD === 'true' ? 'standalone' : undefined`; add `async rewrites()` reading `process.env.BACKEND_API_URL?.replace(/\/+$/, '')` to rewrite `/api/:path*` → `${backend}/api/:path*`.
- `frontend/Dockerfile`: set `ENV DOCKER_BUILD=true` before `npm run build` and allow `NEXT_PUBLIC_API_URL === 'same-origin'` OR exact `https://` origin when `DEPLOYMENT_ENV === 'production'`.
- `types/api.ts`: add `SnapTokenResponse` and optional `snapToken`, `providerStatus`, `providerPaymentType`, `reconciliationNote` on `OrderItem`.
- `api.ts`: support `same-origin` (`''`), add `ordersApi.createSnapToken` & `ordersApi.sync`, remove dead `ticketsApi.book`.

- [ ] **Step 2: Upgrade `frontend/src/app/checkout/[orderId]/page.tsx` to Midtrans Snap Popup**

- Remove `buildSimulatedVa` and fake `TIXFLOW-QRIS|...` QR code.
- Left Bento Card (`PENDING_PAYMENT`): showcase Midtrans Snap supported channels using our official SVG logos in pure `#FFFFFF` pills (`QRIS`, `BCA VA`, `Mandiri VA`, `BNI VA`, `GoPay` + badge *Kartu Kredit & Bank Lainnya*), with clear Bahasa Indonesia Sandbox guidance (*"Pembayaran diproses aman melalui Midtrans Snap Sandbox (gunakan Midtrans Payment Simulator untuk menyelesaikan transaksi demo)."*).
- Right Bento Card (`PENDING_PAYMENT`): keep order summary, 10-minute timer, primary Indigo CTA **"Bayar via Midtrans Snap"** (calls `createSnapToken`, loads `snapJsUrl` with `data-client-key` once, invokes `window.snap.pay(snapToken, { onSuccess, onPending, onError, onClose })`, falls back to `window.open(snapRedirectUrl, '_blank', 'noopener,noreferrer')` if script fails), secondary **"Cek Status Pembayaran"** button (`ordersApi.sync`), and **"Batalkan Pesanan"** button.
- Sync wiring: on `onSuccess` poll `ordersApi.sync` up to 3× (every 2s while `PENDING_PAYMENT`); on `onPending`/`onClose` call `ordersApi.sync` once; when countdown reaches `00:00`, call `ordersApi.sync` first (and only fall back to `loadOrder()` if sync returns `503`/unavailable).
- `PAID` Bento state: render all tickets in `order.tickets` (falling back to `[order.ticket]` if legacy) with pure `#FFFFFF` QR quiet zones (`bgColor="#FFFFFF"`, `fgColor="#1E1D1B"`).

- [ ] **Step 3: Update `handleCreateTier` in `frontend/src/app/admin/dashboard/page.tsx`**

Reject `priceNum > 0 && priceNum < 1000` with `'Harga harus 0 (Gratis) atau minimal Rp 1.000.'` and update the input helper/placeholder if needed.

- [ ] **Step 4: Verify frontend typecheck and both Vercel & Docker production builds**

Run:
```powershell
Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\frontend"
npm run typecheck
npm run build
$env:DOCKER_BUILD="true"; npm run build; Remove-Item Env:DOCKER_BUILD
```
Expected: All three exit 0 with zero TypeScript or Next.js build errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/next.config.ts frontend/Dockerfile frontend/src/types/api.ts frontend/src/lib/api.ts frontend/src/app/checkout/[orderId]/page.tsx frontend/src/app/admin/dashboard/page.tsx
git commit -m "feat(frontend): integrate Midtrans Snap checkout and Vercel same-origin API proxy"
```

---

### Task 8: Repo Hygiene, Documentation Sync & Final Verification

**Files:**
- Delete: `package.json`, `package-lock.json` (root stray `three.js` files)
- Delete: 13 unused legacy images in `frontend/public/images/` (`cover-cybersec.png`, `cover-cybersec.svg`, `cover-musicfest.png`, `cover-musicfest.svg`, `cover-natal.png`, `cover-techfest.png`, `doc-gate-qr.svg`, `doc-gate.png`, `doc-keynote.svg`, `doc-seminar.png`, `doc-workshop.png`, `doc-workshop.svg`, `event-cover.svg`)
- Modify: `.gitignore` (add `*.tsbuildinfo`) & untrack `frontend/tsconfig.tsbuildinfo`
- Modify: `README.md` (document Midtrans Snap Sandbox flow, new endpoints/migration #7, free-tier rules, and Vercel + Render + Neon deployment guide)

**Interfaces:**
- Produces: Clean Git working tree ready for `git push` to `origin/main` and live deployment on Neon + Render + Vercel.

- [ ] **Step 1: Clean stray root files, untrack `tsconfig.tsbuildinfo`, and delete the 13 unused images**

Verify none of the 13 deleted image paths appear anywhere in `frontend/src/`.

- [ ] **Step 2: Update `README.md`**

Sync top callouts, migration list (#7 `20261230020000_add_midtrans_snap_fields`), REST API table (`POST /api/orders/:id/snap-token`, `POST /api/orders/:id/sync`, `POST /api/webhooks/midtrans`), free-tier (`Rp 0`) rules, and concise Vercel + Render + Neon + Midtrans Sandbox deployment section.

- [ ] **Step 3: Run full final verification suite**

Run:
1. Strict UTF-8 scan across all source/doc/config files → `0` issues.
2. `backend`: `npm run typecheck`, `npm test`, `npm run build` → all pass.
3. `frontend`: `npm run typecheck`, `npm run build` → all pass.
4. `git status -sb` → verify zero `.env` secrets, zero `tsbuildinfo`, zero root `package.json`, and all 111 active images intact.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: clean unused assets, sync README for Midtrans Snap and cloud deploy"
```
