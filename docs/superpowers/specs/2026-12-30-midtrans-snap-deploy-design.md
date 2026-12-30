# TixFlow — Midtrans Sandbox Snap Integration & Vercel/Render/Neon Deploy Design

Date: 2026-12-30  
Status: Approved

---

## 1. Intent & Why

TixFlow is being prepared for public portfolio deployment on **Vercel (Next.js frontend) + Render (Express/Prisma backend) + Neon (PostgreSQL 16)** with real **Midtrans Sandbox** payment settlement.

Previously (Stages 1–4), client-triggered payment (`POST /api/orders/:id/pay`) was intentionally fail-closed (`503` in production and by default) because no real provider settlement existed. Integrating Midtrans Snap Sandbox closes the remaining audit gaps (#1, #9, #10) while letting portfolio visitors complete end-to-end concert ticket purchases (browse 33 concerts → select stadium seat or festival quantity → 10-minute hold → pay via Midtrans Snap popup & Midtrans Sandbox Simulator → receive verified QR E-Ticket) safely in production.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Real Midtrans Snap Sandbox payment flow:** Backend initiates Midtrans Snap transactions (`POST /snap/v1/transactions`) and returns a Snap token; frontend opens the Midtrans Snap popup directly on `/checkout/[orderId]`.
2. **Exact expiry alignment:** Midtrans Snap transaction expiry is aligned to the order's 10-minute hold (`order.expiresAt`), rejecting Snap creation if `< 20` seconds remain (Midtrans minimum).
3. **Server-verified, single-path atomic settlement:** Both the Midtrans webhook (`POST /api/webhooks/midtrans`) and the fallback status sync (`POST /api/orders/:id/sync`) funnel through **one shared idempotent database transaction** (`event → tier → order → ticket` lock order) so QR E-Tickets can never be double-issued and quota can never drift.
4. **Strict cryptographic & monetary validation:** Verify webhook `signature_key` using SHA-512 over raw payload fields with `crypto.timingSafeEqual` (safe length check), and strictly validate `gross_amount` (handling Midtrans's `".00"` decimal string format without floating-point drift) and `currency` (`IDR`).
5. **Preserve existing Stage 1–4 security invariants:** Keep `POST /api/tickets/book` retired (`410`), `Idempotency-Key` on `POST /api/orders`, seat inventory validation, session revocation, `Event.createdBy` promoter isolation, and `productionOrigin` CSRF protection for cookie-authenticated endpoints.
6. **Vercel + Render + Neon deployment readiness & repo hygiene:** Proxy `/api/*` via Next.js rewrites on Vercel so `SameSite=Lax; Secure` cookies and `productionOrigin` work same-origin without cross-site cookie blocking; clean up stray root `package.json`, `tsconfig.tsbuildinfo`, and 13 unused legacy images (`16.46 MB`).

### Non-Goals
- Real-money Midtrans Production onboarding / KYC / merchant payout settlement (this design targets **Midtrans Sandbox**; however, the code supports switching via `MIDTRANS_IS_PRODUCTION=true` without code changes).
- Midtrans Core API custom bank-by-bank UI rendering (replaced by Midtrans Snap popup).
- Automated refunds, partial refunds, or chargeback accounting.
- Background cron/queue infrastructure (expiry remains atomic on-demand + aligned with Midtrans expiry; Render free-tier cold starts are handled via the idempotent fallback sync endpoint).

### Anti-Goals (Failure Conditions)
- Allowing any client browser call to directly mark a **paid** (`totalAmount > 0`) order `PAID` without server-side Midtrans verification (webhook signature OR authenticated server-to-server Midtrans Status API response).
- Issuing free tickets (`price === 0`) based on client-supplied amounts, without login, without per-user-per-event caps, or without rate limiting.
- Issuing duplicate E-Tickets when webhook and fallback sync race concurrently.
- Overselling seats/quota if a delayed Midtrans `settlement` arrives after the order already expired (`EXPIRED`) or was cancelled (`CANCELLED`).
- Breaking local Docker/dev workflows or existing 102 backend unit tests.
- Exposing `MIDTRANS_SERVER_KEY` to the frontend, logs, or API error messages.

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :--- |
| **1. Midtrans Snap Popup** | Keep TixFlow Bento checkout summary & 10-minute timer; clicking **"Bayar Sekarang"** requests a server-generated Snap token and opens Midtrans Snap popup (`snap.js`). Webhook + fallback sync settle atomically. | Supports all Sandbox methods (QRIS, BCA/Mandiri/BNI/BRI VA, GoPay, Credit Card) cleanly with minimal bank-specific branching; QR/VA instructions display inside Snap modal rather than custom left Bento card. | **Selected** (user choice) |
| **2. Midtrans Core API** | Keep custom Bento method cards and render Midtrans QRIS/VA strings directly in TixFlow UI. | Preserves custom left Bento UI, but requires per-bank payload mapping and **OVO is unavailable** on standard Sandbox Core API. | Rejected |
| **3. Keep `503` Demo Mode** | Deploy without payment gateway; checkout fails closed with `503`. | Fastest deploy, zero gateway setup, but portfolio visitors cannot experience full checkout-to-QR issuance. | Rejected |

---

## 4. Technical Design

### 4.1 Environment Configuration (`backend/src/config/envSchema.ts`)
Add explicit Midtrans environment variables (values never logged on validation errors):
- `MIDTRANS_SERVER_KEY`: optional string in `development`/`test`; **required** (non-empty) when Midtrans is enabled (`PAYMENT_PROVIDER=midtrans`) or when `NODE_ENV=production` with `PAYMENT_PROVIDER=midtrans`.
- `MIDTRANS_CLIENT_KEY`: optional string in `development`/`test`; **required** alongside `MIDTRANS_SERVER_KEY` so backend can return `clientKey` and `snapJsUrl` to checkout UI (or frontend can read `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` — returning `clientKey` & `snapJsUrl` from `/snap-token` keeps a single source of truth on the backend and avoids build-time key mismatches!).
- `MIDTRANS_IS_PRODUCTION`: `'true' | 'false'`, default `'false'` (selects Sandbox URLs `https://app.sandbox.midtrans.com` / `https://api.sandbox.midtrans.com` vs Production URLs `https://app.midtrans.com` / `https://api.midtrans.com`).
- `PAYMENT_PROVIDER`: `'none' | 'midtrans'`, default `'none'`.
  - When `PAYMENT_PROVIDER=midtrans`: `MIDTRANS_SERVER_KEY` and `MIDTRANS_CLIENT_KEY` are strictly required (fail fast at startup).
  - Existing guardrail preserved: `PAYMENT_SIMULATION=true` and `ALLOW_DEMO_SEED=true` remain **strictly forbidden** in `NODE_ENV=production`.
  - **Reverse-proxy trust for Render + Vercel *(architectural call)*:** Add optional `TRUST_PROXY_HOPS` (integer `1` or `2`, mutually exclusive with `TRUST_PROXY_CIDRS`; default unset = `false`). `app.ts` sets `trust proxy` to `TRUST_PROXY_HOPS` when set, otherwise `TRUST_PROXY_CIDRS` when non-empty, otherwise `false`. All existing Stage 4 `TRUST_PROXY_CIDRS` guardrails (rejecting `'true'`, `'0.0.0.0/0'`, `'::/0'`) and all 26 `production-config.test.ts` tests remain 100% intact, while Render + Vercel avoids `express-rate-limit` v7 `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` and shared-IP global lockouts (`TRUST_PROXY_HOPS=1` for direct Render, or `2` behind Vercel rewrite → Render).
  - `CORS_ORIGIN` must be the exact `https://` Vercel origin (e.g. `https://tixflow.vercel.app`).

### 4.2 Database Schema & Prisma Migration
Add a single additive Prisma migration (`20261230020000_add_midtrans_snap_fields`) to `orders`:
- `snap_token VARCHAR(255)` (nullable) — cached Midtrans Snap token for idempotent re-opening within the 10-minute hold window.
- `snap_redirect_url TEXT` (nullable) — fallback redirect URL from Midtrans Snap.
- `provider_transaction_id VARCHAR(128)` (nullable, unique partial index `WHERE provider_transaction_id IS NOT NULL`) — Midtrans `transaction_id` for audit trail & deduplication.
- `provider_status VARCHAR(32)` (nullable) — last verified Midtrans `transaction_status` (e.g., `pending`, `settlement`, `capture`, `expire`, `cancel`, `deny`).
- `provider_payment_type VARCHAR(64)` (nullable) — raw Midtrans `payment_type` (e.g., `qris`, `bank_transfer`, `echannel`, `gopay`, `credit_card`).
- `reconciliation_note TEXT` (nullable) — populated only if an anomaly occurs (e.g., late `settlement` received after local order already `EXPIRED` or `CANCELLED`, so operator/audit can see it without overselling).

Existing `paymentMethod` enum (`QRIS | VA_BCA | VA_MANDIRI | VA_BNI | GOPAY | OVO`) stays intact for backwards compatibility; we map known Midtrans `payment_type` + `va_numbers[0].bank` to `PaymentMethod` when it matches (e.g., `qris` → `QRIS`, `bank_transfer` + `bca` → `VA_BCA`, `bank_transfer` + `bni` → `VA_BNI`, `echannel` → `VA_MANDIRI`, `gopay` → `GOPAY`), and store the exact provider string in `providerPaymentType` + `paymentRef` (e.g., VA number or Midtrans `transaction_id`) so credit card / BRI / Permata / ShopeePay work cleanly without breaking the enum!

### 4.3 Midtrans Client Service (`backend/src/services/midtrans.ts`)
Pure Node 22 `fetch`-based client (zero extra heavy SDK dependency, 100% unit-testable with `vi.stubGlobal('fetch', ...)` and clean timeout via `AbortSignal.timeout(10_000)`):
- **Auth header:** `Authorization: Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`.
- **Endpoints:**
  - Sandbox Snap: `https://app.sandbox.midtrans.com/snap/v1/transactions` (Prod: `https://app.midtrans.com/snap/v1/transactions`).
  - Sandbox Core Status: `https://api.sandbox.midtrans.com/v2/${encodeURIComponent(orderCode)}/status` (Prod: `https://api.midtrans.com/v2/.../status`).
  - Sandbox Snap JS: `https://app.sandbox.midtrans.com/snap/snap.js` (Prod: `https://app.midtrans.com/snap/snap.js`).
- **Snap Payload Construction & Expiry Alignment (Constraint a):**
  - `transaction_details`: `{ order_id: order.orderCode, gross_amount: order.totalAmount }` (integer IDR).
  - `item_details`: ticket line (`price: order.tier.price`, `quantity: order.quantity`, `name` truncated to 50 chars per Midtrans spec) + admin fee line (`price: order.adminFee`, `quantity: 1`, `name: 'Biaya Layanan'`) when `adminFee > 0` — ensuring `sum(item_details) === gross_amount` exactly!
  - `customer_details`: `{ first_name: user.name, email: user.email }`.
  - `expiry`:
    - Compute `remainingSeconds = Math.floor((order.expiresAt.getTime() - now.getTime()) / 1000)`.
    - If `remainingSeconds < 20`: reject locally (expire order if `<= 0`, else return `409` *"Waktu pembayaran hampir habis (< 20 detik). Silakan buat pesanan baru."*).
    - Pass `expiry: { start_time: formatMidtransTimestamp(now), unit: 'seconds', duration: Math.min(600, remainingSeconds) }` where `formatMidtransTimestamp` outputs `yyyy-MM-dd HH:mm:ss +0700` (WIB).
    - Pass `page_expiry: { duration: Math.max(5, Math.ceil(remainingSeconds / 60)), unit: 'minutes' }` (respects Midtrans's 5-minute minimum for `page_expiry` while `expiry` enforces the exact remaining seconds on the transaction itself).
- **Signature & Amount Verification Helpers (`backend/src/services/midtrans.ts` — Constraint c):**
  - `verifyMidtransSignature({ orderId, statusCode, grossAmountRaw, signatureKey }, serverKey)`:
    - Computes `expectedHex = crypto.createHash('sha512').update(`${orderId}${statusCode}${grossAmountRaw}${serverKey}`).digest('hex')`.
    - Normalizes `receivedHex = signatureKey.trim().toLowerCase()`.
    - Validates `/^[0-9a-f]{128}$/.test(receivedHex)`.
    - Converts both to `Buffer.from(..., 'hex')` (64 bytes each), checks `expectedBuf.length === receivedBuf.length`, then returns `crypto.timingSafeEqual(expectedBuf, receivedBuf)`.
  - `parseMidtransGrossAmount(raw: string | number): number | null`:
    - Accepts string matching `/^\d+(?:\.00)?$/` (or safe non-negative integer number).
    - Rejects non-zero decimals (`"256000.50"`), negative numbers, whitespace padding, scientific notation, or NaN.
    - Returns integer IDR value for exact equality check `parsedAmount === order.totalAmount`.
    - Crucially, `signature_key` hashing ALWAYS uses the untouched raw string `gross_amount` received from Midtrans.

### 4.4 API Routes & Middleware Ordering (`backend/src/app.ts`, `order.routes.ts`, `webhook.routes.ts`)
1. **Webhook route mounted BEFORE `productionOrigin` (`backend/src/app.ts`):**
   - `POST /api/webhooks/midtrans` MUST be mounted **before** `app.use('/api', globalRateLimiter, productionOrigin)` (with its own dedicated rate limiter, e.g., 120 req/min, and `express.json({ limit: '256kb' })`), because Midtrans server-to-server webhooks do not send a browser `Origin` header.
   - Protected instead by **strict `signature_key` SHA-512 `timingSafeEqual` verification** + `PAYMENT_PROVIDER=midtrans` check (`503` if Midtrans not configured, `401` on invalid/missing signature).
2. **Order Snap Initiation (`POST /api/orders/:id/snap-token`, `PARTICIPANT` only, owner only):**
   - Behind `authenticate`, `authorizeRole(Role.PARTICIPANT)`, and `productionOrigin`.
   - Returns `503` if `PAYMENT_PROVIDER !== 'midtrans'`.
   - Inside short DB check (or lock): verify ownership, status `PENDING_PAYMENT`, and `expiresAt > now`.
   - If `order.snapToken` already cached → return `200` with `{ snapToken, snapRedirectUrl, clientKey, snapJsUrl, expiresAt }`.
   - Otherwise, check `remainingSeconds >= 20`, call Midtrans Snap API **outside** any long DB lock (so network I/O never holds PostgreSQL row locks!), then persist `snapToken` & `snapRedirectUrl` via conditional update (`where: { id, status: 'PENDING_PAYMENT', snapToken: null }`) and return `200`. If a parallel click already saved a token, re-read and return the persisted token cleanly.
   - *(Note: if user clicks "Bayar Sekarang" twice concurrently before any token exists, guard with `pg_advisory_xact_lock` only during check/persist or let conditional update pick the winner — even cleaner: serialize per-order token creation with an in-memory promise map or let Midtrans idempotently reject duplicate `order_id` (`406`/`400`), in which case re-read DB! Builder can settle exact concurrency guard for duplicate Snap initiation.)*
3. **Fallback Status Sync (`POST /api/orders/:id/sync`, `PARTICIPANT` only, owner only):**
   - Called by frontend after Snap `onSuccess` / `onPending` / `onClose`, when the checkout countdown reaches `00:00` (before falling back to `GET /api/orders/:id`), or via the manual **"Cek Status Pembayaran"** button (crucial for Render free-tier cold start or delayed webhooks).
   - **Must NOT call `releaseExpiredOrders` prior to querying Midtrans Status API** *(architectural call)* — otherwise a legitimate payment completed right before `00:00` could be swept to `EXPIRED` before status sync settles it.
   - Verifies `order.userId === req.user.userId` and `PAYMENT_PROVIDER === 'midtrans'`.
   - If `order.status !== 'PENDING_PAYMENT'` → immediately return current order + `tickets[]` without calling Midtrans.
   - Calls Midtrans Status API `GET /v2/{order.orderCode}/status` using server-side `MIDTRANS_SERVER_KEY` (never trusts client status).
   - If Midtrans returns `status_code: '404'` (transaction not yet chosen in Snap): if `order.expiresAt <= now`, sweep this tier atomically and return the updated `EXPIRED` order; otherwise return current `PENDING_PAYMENT` order (`200 OK`, no error).
   - Otherwise passes the server-fetched Midtrans payload into the **exact same** `reconcileOrderFromProvider()` atomic function used by the webhook!
4. **Legacy `POST /api/orders/:id/pay`:**
   - Stays strictly disabled in production and by default (`503`), only usable when `NODE_ENV !== 'production' && PAYMENT_SIMULATION === 'true'` so existing Stage 1–4 security tests and local non-Midtrans tests keep passing 100%!
5. **Cancellation (`POST /api/orders/:id/cancel`):**
   - Keeps existing atomic `PENDING_PAYMENT -> CANCELLED` + quota restore. If `order.snapToken` exists and `PAYMENT_PROVIDER === 'midtrans'`, best-effort notify Midtrans `POST /v2/{orderCode}/cancel` *after* DB commit (ignoring 404/412 if user never picked a method in Snap, so local cancellation is never blocked by network issues).

### 4.5 Single Atomic Settlement Engine (`backend/src/services/orderSettlement.ts` — Constraint b)
Both `POST /api/webhooks/midtrans` and `POST /api/orders/:id/sync` call **`reconcileOrderFromProvider(prisma, input)`**:

```text
Input: { orderCode, transactionId, transactionStatus, fraudStatus, paymentType, paymentRef, grossAmountRaw, currency, source: 'webhook' | 'sync' }
```

Inside `transactionWithRetry(prisma, async (tx) => { ... })`:
1. Locate `order.id` by `orderCode` (un-locked lookup). If not found → return `{ outcome: 'not_found' }`: `POST /api/orders/:id/sync` responds `404`, while `POST /api/webhooks/midtrans` (after verifying valid `signature_key`) responds `200` acknowledged-ignored so Midtrans does not retry indefinitely for foreign/test orders.
2. Acquire locks in universal Stage 3 order: `await lockOrderInventory(tx, orderId)` (`event -> tier`), then `SELECT ... FROM orders WHERE id = $1 FOR UPDATE`.
3. Validate `currency` (if provided, must be `'IDR'`) and `parseMidtransGrossAmount(grossAmountRaw) === order.totalAmount` (mismatch → throw `400`/`422` without mutating state!).
4. Classify Midtrans outcome:
   - **`SETTLED`:** `transactionStatus === 'settlement'` OR (`transactionStatus === 'capture'` && `fraudStatus === 'accept'`).
   - **`PENDING`:** `transactionStatus === 'pending'` OR (`transactionStatus === 'capture'` && `fraudStatus === 'challenge'`) OR **`transactionStatus === 'deny'`** *(architectural call: in Midtrans Snap, a denied credit card does NOT terminate the Snap session — the customer can retry another card or switch to QRIS/VA under the same `order_id`, so `deny` records `providerStatus = 'deny'` while keeping `PENDING_PAYMENT` and the active hold)*.
   - **`EXPIRED`:** `transactionStatus === 'expire'`.
   - **`CANCELLED`:** `transactionStatus === 'cancel'`.
5. **State Machine Transitions (Strictly Idempotent):**
   - If `order.status === 'PAID'`:
     - Already settled! Return `{ outcome: 'already_paid', order }` (zero new tickets created).
   - If `outcome === 'PENDING'`:
     - Update `providerTransactionId`, `providerStatus`, `providerPaymentType` (if changed), keep `PENDING_PAYMENT`, return `{ outcome: 'pending', order }`.
   - If `outcome === 'SETTLED'` and `order.status === 'PENDING_PAYMENT'`:
     - **Issue tickets even if `order.expiresAt <= now`** *(architectural call: because the row is locked and still `PENDING_PAYMENT`, the seat/quota is still exclusively held by this order and Midtrans has confirmed payment — honoring it prevents false expiry failures under Render cold-start / webhook latency without any overselling risk)*.
     - Revalidate seat via `validateSeat(tier.event, order.tierId, order.seatNumber, order.quantity)`.
     - Check existing tickets for `orderId: order.id`: if `existingTickets.length > 0`, never create duplicates (defense-in-depth).
     - Insert `order.quantity` `VALID` tickets (with `orderId: order.id`, `seatNumber: i === 0 ? order.seatNumber : null`).
     - Update `order`: `status = 'PAID'`, `paidAt = new Date()`, `ticketId = createdTickets[0].id`, `paymentMethod = mappedMethod`, `paymentRef`, `providerTransactionId`, `providerStatus`, `providerPaymentType`.
     - Return `{ outcome: 'paid', order, tickets }`.
   - If `outcome === 'SETTLED'` and `order.status` is `'EXPIRED'` or `'CANCELLED'` (late webhook after hold released):
     - **Do NOT oversell / do NOT issue tickets.** Record `providerTransactionId`, `providerStatus`, and `reconciliationNote = 'Late Midtrans settlement received after order expired/cancelled; manual refund/reconciliation required.'`. Return `{ outcome: 'late_settlement_flagged', order }`.
   - If `outcome === 'EXPIRED'` or `'CANCELLED'` and `order.status === 'PENDING_PAYMENT'`:
     - Update `order.status` to `EXPIRED` or `CANCELLED`, record `providerTransactionId` & `providerStatus`, and execute `UPDATE ticket_tiers SET remaining_quota = LEAST(total_quota, remaining_quota + quantity) WHERE id = tierId`.
     - Return `{ outcome: 'released', order }`.
   - Otherwise (already `EXPIRED` / `CANCELLED`): idempotent no-op, return current order.

### 4.6 Free Ticket Tiers (`price === 0`) & Tier Price Validation *(User Choice: Option A)*
1. **Tier price validation (`backend/src/schemas/event.schema.ts` & `/admin/dashboard`):**
   - `createTierSchema` accepts `price === 0` (explicitly free) **OR** integer `price >= 1000` (Midtrans-safe IDR minimum for paid tiers).
   - Rejects negative prices (`price < 0`) and sub-minimum paid prices (`1 <= price <= 999`) with `400 Bad Request`.
2. **Server-side pricing invariant (`backend/src/controllers/order.controller.ts`):**
   - `amount`, `adminFee`, and `totalAmount` are computed exclusively from the locked DB row (`tierRow.price`) inside the transaction.
   - Defensive guard: reject `tierRow.price < 0` (never allow negative totals); `adminFee = 0` and `totalAmount = 0` apply strictly when `tierRow.price === 0`.
   - Paid tiers (`tierRow.price > 0`) must also satisfy `totalAmount >= 1000` before Snap initiation.
3. **Authenticated, capped, rate-limited atomic free issuance (`POST /api/orders`):**
   - Requires authenticated `PARTICIPANT` (`authenticate`, `authorizeRole(Role.PARTICIPANT)`, `productionOrigin`) and mandatory `Idempotency-Key`.
   - Protected by a dedicated order-creation rate limiter (`POST /api/orders`, e.g., **max 15 requests / 15 minutes** per user/IP, skipped only in `NODE_ENV=test`) in addition to the global limiter so no single account/IP can drain free quota.
   - **Per-user-per-event cap (max 2 free tickets per user per event *(architectural call: configurable constant `MAX_FREE_TICKETS_PER_USER_PER_EVENT = 2`, enforced inside the `event -> tier` `FOR UPDATE` lock)*):** Count existing non-cancelled tickets owned by `userId` on free tiers (`tier.price === 0`) of the same `eventId`; if `existingFreeTickets + qty > 2`, reject with `409 Conflict`.
   - When `tierRow.price === 0 && totalAmount === 0`: inside the same `event -> tier -> order -> ticket` transaction, decrement `remaining_quota`, create the `Order` directly as `PAID` (`paidAt = now`, `paymentRef = 'FREE-' + orderCode`, `providerStatus = 'free_issuance'`, `ticketId = createdTickets[0].id`), and issue `qty` `VALID` tickets linked via `orderId`. Subsequent retries with the same `Idempotency-Key` replay the `PAID` order + `tickets[]` (`200 OK`) without issuing extra tickets.
   - Frontend `/checkout/[orderId]` immediately renders the `PAID` E-Ticket Bento screen for free orders (never loads Midtrans Snap).

### 4.7 Frontend Checkout UX (`frontend/src/app/checkout/[orderId]/page.tsx`)
Preserves our **Warm Obsidian Dark / Warm Cream Light Bento design** & locked accent rules (Indigo CTA, Warm Charcoal active pills, pure `#FFFFFF` QR quiet zones & official payment logo pills):
- **Left Bento Card (`PENDING_PAYMENT`):**
  - Displays supported Midtrans Snap payment channels cleanly with our official SVG logos (`QRIS`, `BCA VA`, `Mandiri VA`, `BNI VA`, `GoPay`, plus badge *Kartu Kredit & Bank Lainnya via Midtrans Snap*) — removing fake client-generated VA (`buildSimulatedVa`) and fake `TIXFLOW-QRIS|...` QR!
  - Clear note for Sandbox portfolio visitors: *"Pembayaran diproses aman melalui Midtrans Snap Sandbox (gunakan Midtrans Payment Simulator untuk menyelesaikan transaksi demo)."*
- **Right Bento Card (`PENDING_PAYMENT`):**
  - Retains order summary, seat/quantity info, exact 10-minute countdown timer (`MM:SS`), and total IDR.
  - Primary Indigo button **"Bayar via Midtrans Snap"**:
    1. Calls `POST /api/orders/:id/snap-token`.
    2. Dynamically loads `snapJsUrl` (`data-client-key={clientKey}`) if not yet loaded on `window.snap`.
    3. Opens `window.snap.pay(snapToken, { onSuccess, onPending, onError, onClose })` (falls back to `window.open(snapRedirectUrl)` only if script load fails).
    4. On `onSuccess` / `onPending` / `onClose` — and when the `00:00` countdown reaches zero (before falling back to `GET /api/orders/:id`) — calls `POST /api/orders/:id/sync` (with short retry polling 3× every 2s while `PENDING_PAYMENT` after `onSuccess` to catch webhook/status propagation) and immediately transitions to the `PAID` Bento state with QR E-Ticket(s)!
  - Secondary **"Cek Status Pembayaran"** button (calls `POST /api/orders/:id/sync`) for users who paid in another tab (e.g. Midtrans Simulator) + **"Batalkan Pesanan"** button.
- **`PAID` Bento State:**
  - Shows all issued tickets (`order.tickets` when `quantity > 1`, or `order.ticket` fallback) with pure `#FFFFFF` QR quiet zones and link to `/my-tickets`.

### 4.8 Vercel + Render + Neon Deployment Readiness & Repo Hygiene
1. **Same-Origin Proxy on Vercel (`frontend/next.config.ts` & `frontend/src/lib/api.ts`):**
   - `next.config.ts`:
     - `output: process.env.DOCKER_BUILD === 'true' ? 'standalone' : undefined` (keeps Docker builds standalone while staying native on Vercel).
     - `async rewrites()`: when `BACKEND_API_URL` is configured (server-side Vercel env, e.g., `https://tixflow-api.onrender.com`), rewrite `/api/:path*` → `${BACKEND_API_URL}/api/:path*`.
   - `frontend/src/lib/api.ts`:
     - Support `NEXT_PUBLIC_API_URL === 'same-origin'` → `API_BASE_URL = ''` (relative `/api/...`), while keeping `'http://localhost:4000'` fallback in local dev.
   - **Why this works cleanly:** Browser requests go to `https://tixflow.vercel.app/api/...` → same-origin `tixflow_token` (`HttpOnly; Secure; SameSite=Lax`) is never blocked by Chrome/Safari, and Vercel forwards the `Origin: https://tixflow.vercel.app` header cleanly to Render so `productionOrigin` passes!
   - *(Note on Next.js rewrite `Set-Cookie` & `Origin`: verify `BACKEND_API_URL` proxy preserves `Set-Cookie` & `Origin` headers; in `productionOrigin.ts`, `Origin` matches `CORS_ORIGIN=https://tixflow.vercel.app`.)*
2. **Render (`backend/`) Configuration:**
   - Render Free Web Service (region Singapore), Root Directory `backend`, Build Command `npm ci && npx prisma generate && npm run build`, Start Command `npx prisma migrate deploy && npm start` (or Docker using `backend/Dockerfile`).
   - Env vars: `NODE_ENV=production`, `DATABASE_URL` (Neon Direct URL with `sslmode=require`), `JWT_SECRET` (64-hex random), `CORS_ORIGIN=https://<vercel-domain>`, `COOKIE_SECURE=true`, `TRUST_PROXY_HOPS=2` (for Vercel rewrite → Render, or `1` for direct Render), `PAYMENT_PROVIDER=midtrans`, `MIDTRANS_IS_PRODUCTION=false`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `PAYMENT_SIMULATION=false`, `ALLOW_DEMO_SEED=false`.
   - Midtrans Dashboard Notification URL set to `https://<render-domain>/api/webhooks/midtrans`.
3. **Neon (`PostgreSQL 16`):**
   - Free Tier, region Singapore. Use **Direct** connection string (no `-pooler`) so `prisma migrate deploy`, `SELECT ... FOR UPDATE`, and `pg_advisory_xact_lock` behave identically to local PostgreSQL 16.
   - Initial one-time seed executed locally against Neon with `ALLOW_DEMO_SEED=true NODE_ENV=development DATABASE_URL=<neon-direct-url> npm run prisma:seed` (while `orders` table is empty) to load the 33 concerts & demo accounts.
4. **Repo Hygiene (before GitHub push):**
   - Remove unused root `package.json` and `package-lock.json` (`three.js` leftovers).
   - Add `*.tsbuildinfo` to `.gitignore` and untrack `frontend/tsconfig.tsbuildinfo`.
   - Delete 13 unused legacy placeholder images in `frontend/public/images/` (`16.46 MB` saved; all 111 active concert/artist/payment assets preserved).
   - Remove dead `ticketsApi.book` helper from `frontend/src/lib/api.ts` (optional clean-up).

---

## 5. Testing & Verification Plan
- **Unit & API Tests (Vitest, mocked `fetch` + mocked Prisma):**
  - `verifyMidtransSignature`: valid SHA-512 passes (`timingSafeEqual`), wrong key/tampered amount/wrong length/non-hex rejected (`401`).
  - `parseMidtransGrossAmount`: `"256000.00"` and `"256000"` pass; `"256000.50"`, `"-100.00"`, `"abc"`, `""` rejected.
  - Snap expiry calculation: aligns `duration` (seconds) to `order.expiresAt`, rejects `< 20` seconds remaining (`409`), reuses cached `snapToken` idempotently.
  - Webhook route bypasses `productionOrigin` (accepts server-to-server POST without `Origin`) while requiring valid `signature_key`; cookie-authenticated routes still enforce `productionOrigin` in production.
  - Single atomic settlement (`reconcileOrderFromProvider`): `settlement` and `capture+accept` issue `quantity` tickets once; `capture+challenge`, `pending`, and `deny` do not issue tickets and do not restore quota; `expire` and `cancel` restore quota once; duplicate webhook + sync calls never issue duplicate tickets; late `settlement` on an `EXPIRED`/`CANCELLED` order flags `reconciliationNote` without overselling; gross amount mismatch rejected.
  - Free-tier (`price === 0`) & tier price rules: `createTierSchema` accepts `0` and `>= 1000`, rejects `< 0` and `1..999`; free orders require auth, enforce `MAX_FREE_TICKETS_PER_USER_PER_EVENT = 2` atomically under lock, issue `PAID` + `tickets[]` in one transaction, replay idempotently without extra tickets, and reject negative DB prices.
  - Snap `deny` status keeps `PENDING_PAYMENT` (no premature cancellation/quota release) so in-popup retry works; verified `SETTLED` on a still-held `PENDING_PAYMENT` order issues tickets even if `expiresAt <= now`; `TRUST_PROXY_HOPS` (1–2) works without weakening Stage 4 `TRUST_PROXY_CIDRS` rejections.
  - Existing 102 backend unit tests continue to pass.
- **Build & Typecheck:**
  - `backend`: `npm run typecheck`, `npm run build`, `npm test`.
  - `frontend`: `npm run typecheck`, `npm run build` (both default Vercel mode and `DOCKER_BUILD=true` standalone mode).
- **Live End-to-End Verification (after Neon + Render + Vercel + Midtrans Sandbox setup):**
  - Verify `GET https://<vercel-domain>/api/health` (`200`), login as `peserta@tixflow.test` (cookie persists across reload), book a ticket → open Midtrans Snap popup → pay via Midtrans Sandbox Simulator → webhook & sync transition order to `PAID` → QR E-Ticket appears in `/my-tickets` and scans cleanly in `/admin/scan`.

---

## 6. Left to the Builder
- Exact file/helper layout inside `backend/src/services/` and `backend/src/routes/webhook.routes.ts`.
- Exact Vitest test file organization for Midtrans & settlement tests.
- Exact wording of Midtrans Sandbox helper banners on `/checkout/[orderId]` (keeping Bahasa Indonesia consistency and Warm Obsidian/Cream semantic tokens).
- In-process concurrency guard for simultaneous clicks on `POST /api/orders/:id/snap-token`.
