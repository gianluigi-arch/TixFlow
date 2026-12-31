# Tiered Access Management, Temporary Gate Scanners & Payment Monitor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement 3-tier RBAC (`SUPER_ADMIN`, `PANITIA`, `PARTICIPANT`), per-event Admin Event provisioning/management, time-limited device-scoped gate scanner access (`/gate`), and role-scoped Payment & Reconciliation monitoring across TixFlow backend and frontend.

**Architecture:** Extend PostgreSQL/Prisma with additive schema changes (`SUPER_ADMIN` role, `users.is_active`, `events.managed_by` backfilled from `created_by`, `scanner_access_codes`, `scanner_sessions`, and ticket check-in audit columns). Mount dedicated `/api/admin/*` and `/api/gate/*` Express routers with a separate `tixflow_scanner_token` HttpOnly cookie and venue-Wi-Fi-safe rate limiting, then modularize `/admin/dashboard` into role-adaptive Bento tabs and add a mobile-first `/gate` scanner page.

**Tech Stack:** Node.js 22, Express, TypeScript, Zod, Prisma ORM 6, PostgreSQL 16 (Neon), Vitest + Supertest, Next.js 15 App Router, React 19, Tailwind CSS, `lucide-react`, `html5-qrcode`.

**Spec:** [docs/superpowers/specs/2026-12-31-tiered-access-scanner-payments-design.md](../specs/2026-12-31-tiered-access-scanner-payments-design.md)

## Global Constraints

- Migration MUST be 100% additive with zero data loss on live Neon PostgreSQL (which already has 33 concerts and customer orders); backfill `events.managed_by = events.created_by WHERE managed_by IS NULL`; never reference newly added PG enum value `'SUPER_ADMIN'` in DML inside the same migration transaction.
- Scanner access codes use `TXF-XXXX-XXXX` with unambiguous 32-char alphabet (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), stored ONLY as SHA-256 hex (`code_hash`); plaintext returned once on creation.
- Scanner redeem accepts ONLY `{ code, staffName }` (2–80 chars, NO gate field), enforces `startsAt <= now <= expiresAt` and `activeSessions < maxDevices` inside `SELECT ... FOR UPDATE`, and validates expiry + revocation on **every** check-in request.
- `POST /api/gate/redeem` rate limit is `10 failed attempts / 15 min per IP` (`skipSuccessfulRequests: true`); `POST /api/tickets/checkin` is excluded from IP-based `globalRateLimiter` and uses per-actor rate limiting (`600 req / 15 min` keyed by `scanner:<sessionId>` or `user:<userId>`).
- `PANITIA` responses on `/api/admin/payments*` MUST omit `adminFee`, `totalAmount`, `platformFeeRevenue`, and `grossRevenue` (showing EO net `amount` / `organizerRevenue` only); `SUPER_ADMIN` sees all events and all revenue fields.
- Deactivating an Admin Event (`isActive = false`) bumps `session_version` via DB trigger, rejects login (`403`) & existing JWTs (`401`), and leaves active `scanner_access_codes` / `scanner_sessions` intact.
- Preserve Warm Obsidian & Warm Cream 32 semantic CSS tokens, pure `#FFFFFF` QR quiet zones, zero hardcoded UI hex, zero broken UTF-8 bytes, and all existing backend tests passing.

## Review Focus

1. **Coexisting `PARTICIPANT` + `SCANNER` cookies on staff phone:** A staff member logged in as `PARTICIPANT` who redeems a `/gate` code must scan tickets cleanly via `X-TixFlow-Actor: scanner` without `403` and without clearing their `tixflow_token` (tested in Task 4).
2. **Suspended EO vs live gate scanners:** Deactivating a `PANITIA` account immediately rejects their active JWT (`401`) and future logins (`403`), while an active `scanner_session` for that EO's event still checks in tickets `200 OK` (tested in Tasks 2, 3 & 4).
3. **Mid-shift expiry & single-device revocation:** Scanning 1 second after `expiresAt` or after revoking only device A returns `401` and clears cookie, while device B on the same access code still scans `200 OK` (tested in Task 4).
4. **Payment DTO leak guard & `OTHER` channel reconciliation:** `PANITIA` never receives `adminFee`/`totalAmount`/`grossRevenue`/`platformFeeRevenue` and gets `403` on foreign `eventId`; paid Midtrans orders with `paymentMethod = null` (`providerPaymentType = 'credit_card'`) aggregate under `OTHER` so `SUM(byPaymentMethod)` equals `totals.paidOrders` & totals 100% (tested in Task 3).
5. **Atomic rollback on duplicate Admin Event email:** `POST /api/events` with an existing `adminAccount.email` returns `409 Conflict` and leaves zero orphaned event rows (tested in Task 2).

---

### Task 1: Additive Prisma Schema, SQL Migration, Demo Seed & Super Admin Provisioning CLI

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261231000000_tiered_access_scanner_payments/migration.sql`
- Modify: `backend/prisma/seed.ts:535-620`
- Create: `backend/scripts/provision-super-admin.ts`
- Modify: `backend/package.json`

**Interfaces:**
- Produces Prisma types/models: `Role.SUPER_ADMIN`, `User.isActive`, `Event.managedBy` + `Event.manager`, `ScannerAccessCode`, `ScannerSession`, `Ticket.checkedInByName`, `Ticket.scannerSessionId`.
- Produces CLI script: `npm run admin:provision` reading `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_NAME`.

- [ ] **Step 1: Update `backend/prisma/schema.prisma`**

Add `SUPER_ADMIN` to `enum Role`; add `isActive Boolean @default(true) @map("is_active")`, named relations `events Event[] @relation("CreatedEvents")`, `managedEvents Event[] @relation("ManagedEvents")`, `createdScannerCodes ScannerAccessCode[]` to `User`; add `managedBy String? @map("managed_by") @db.Uuid`, `manager User? @relation("ManagedEvents", ...)`, `scannerAccessCodes`, `scannerSessions`, `@@index([managedBy])` to `Event`; add `ScannerAccessCode` (`scanner_access_codes`) and `ScannerSession` (`scanner_sessions`) models per Spec §4.1; add `checkedInByName String? @map("checked_in_by_name") @db.VarChar(80)`, `scannerSessionId String? @map("scanner_session_id") @db.Uuid`, relation `scannerSession` (`onDelete: SetNull`), and `@@index([scannerSessionId])` to `Ticket`.

- [ ] **Step 2: Create additive SQL migration `backend/prisma/migrations/20261231000000_tiered_access_scanner_payments/migration.sql`**

Include:
1. `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';` (no DML referencing `'SUPER_ADMIN'` in this file).
2. `ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;`
3. `CREATE OR REPLACE FUNCTION invalidate_user_sessions()` updating the trigger condition to check `role`, `password_hash`, **and** `is_active`.
4. `ALTER TABLE events ADD COLUMN managed_by UUID REFERENCES users(id) ON DELETE SET NULL;`, `UPDATE events SET managed_by = created_by WHERE managed_by IS NULL;`, `CREATE INDEX events_managed_by_idx ON events (managed_by);`.
5. `CREATE TABLE scanner_access_codes` with `UNIQUE (code_hash)`, `CHECK (max_devices >= 1 AND max_devices <= 200)`, `CHECK (expires_at > starts_at)`, and composite index `(event_id, revoked_at, expires_at)`.
6. `CREATE TABLE scanner_sessions` with `UNIQUE (token_hash)` and indexes `(access_code_id, revoked_at)`, `(event_id, revoked_at)`.
7. `ALTER TABLE tickets ADD COLUMN checked_in_by_name VARCHAR(80), ADD COLUMN scanner_session_id UUID REFERENCES scanner_sessions(id) ON DELETE SET NULL;` and index `(scanner_session_id)`.

- [ ] **Step 3: Update `backend/prisma/seed.ts` and create `backend/scripts/provision-super-admin.ts`**

- In `seed.ts`, upsert demo `developer@tixflow.test` / `Developer123!` (`Role.SUPER_ADMIN`, `isActive: true`) and set `createdBy: developer.id, managedBy: panitia.id` on all 33 seeded concerts.
- In `provision-super-admin.ts`, validate `SUPER_ADMIN_EMAIL` (valid email), `SUPER_ADMIN_PASSWORD` (`>= 12` chars in `NODE_ENV=production`, `>= 8` otherwise), `SUPER_ADMIN_NAME` (default `'TixFlow Developer'`), hash with `bcrypt` (10 rounds), upsert `Role.SUPER_ADMIN` with `isActive: true` without touching existing orders/events, and register `"admin:provision": "tsx scripts/provision-super-admin.ts"` in `backend/package.json`.

- [ ] **Step 4: Generate Prisma Client & verify schema compiles**

Run: `Set-Location backend; npx prisma validate; npx prisma generate; npm run typecheck`
Expected: `The schema at prisma\schema.prisma is valid`, Prisma Client generated, `tsc --noEmit` exits 0.

- [ ] **Step 5: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations/20261231000000_tiered_access_scanner_payments/migration.sql backend/prisma/seed.ts backend/scripts/provision-super-admin.ts backend/package.json
git commit -m "feat(db): add SUPER_ADMIN, event manager, and scanner access tables"
```

---

### Task 2: Auth & RBAC Upgrade (`SUPER_ADMIN`, `isActive`, `managedBy`, Event Creation + Reassignment)

**Files:**
- Modify: `backend/src/utils/jwt.ts`
- Modify: `backend/src/middlewares/auth.ts`
- Modify: `backend/src/controllers/auth.controller.ts`
- Modify: `backend/src/schemas/event.schema.ts`
- Modify: `backend/src/controllers/event.controller.ts`
- Modify: `backend/src/routes/event.routes.ts`
- Modify: `backend/tests/event-access.test.ts`
- Modify: `backend/tests/session-security.test.ts`
- Create: `backend/tests/tiered-admin.test.ts`

**Interfaces:**
- Consumes: Task 1 Prisma models (`Role.SUPER_ADMIN`, `User.isActive`, `Event.managedBy`).
- Produces:
  - `backend/src/utils/jwt.ts`: `SCANNER_COOKIE_NAME = 'tixflow_scanner_token'`, `getScannerCookieOptions(expiresAt: Date)`, `getClearScannerCookieOptions()`, updated `verifyAuthToken` accepting all `Role` values.
  - `req.user`: `{ userId: string; email: string; name: string; role: Role; sessionVersion: number }`.
  - Routes: `POST /api/events` (`SUPER_ADMIN` only, atomic `adminAccount` or `managedByUserId`), `GET /api/events/managed` (`SUPER_ADMIN` all / `PANITIA` `managedBy`), `POST /api/events/:id/tiers` (`SUPER_ADMIN` or owning `PANITIA`), `PATCH /api/events/:id/manager` (`SUPER_ADMIN` only).

- [ ] **Step 1: Write failing tests in `backend/tests/tiered-admin.test.ts` and update `session-security.test.ts` / `event-access.test.ts`**

Add tests pinning:
- `verifyAuthToken` & `authenticate` accept `SUPER_ADMIN` and reject `isActive: false` with `401`.
- `POST /api/auth/login` rejects inactive user (`isActive: false`) with `403`.
- `POST /api/events` returns `403` for `PANITIA`, `400` when both or neither of `adminAccount`/`managedByUserId` provided, `409` on duplicate `adminAccount.email` with zero orphaned event creation (Review Focus #5), and `201` when `SUPER_ADMIN` creates event + new `PANITIA` account atomically (returning `{ event, assignedAdmin }`) or assigns an existing active `PANITIA`.
- `GET /api/events/managed` queries `{ where: { managedBy } }` for `PANITIA` and unfiltered for `SUPER_ADMIN`.
- `POST /api/events/:id/tiers` allows `SUPER_ADMIN` on any event and `PANITIA` only when `event.managedBy === userId`.
- `PATCH /api/events/:id/manager` (`SUPER_ADMIN` only) reassigns `managedBy` to an active `PANITIA` (rejects `PARTICIPANT`/`SUPER_ADMIN`/inactive `PANITIA` with `400`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `Set-Location backend; npx vitest run tests/tiered-admin.test.ts tests/event-access.test.ts tests/session-security.test.ts`
Expected: FAIL on missing `SUPER_ADMIN` acceptance, `isActive` checks, `managedBy` filtering, and `/manager` route.

- [ ] **Step 3: Implement auth, event schema, controller, and route updates**

- `jwt.ts`: validate `Object.values(Role).includes(decoded.role)`; export `SCANNER_COOKIE_NAME`, `getScannerCookieOptions(expiresAt)`, `getClearScannerCookieOptions()`.
- `auth.ts`: select `name` & `isActive` in `authenticate`, reject `!user.isActive` with `401`, attach `name` on `req.user`.
- `auth.controller.ts`: select `isActive` in `login`, throw `403` if `!userRecord.isActive`; include `isActive` in `publicUserSelect`.
- `event.schema.ts`: extend `createEventSchema` with `adminAccount?: { name, email, password }` and `managedByUserId?: uuid` with `.refine` enforcing XOR; add `reassignManagerSchema` with same XOR validation.
- `event.controller.ts` & `event.routes.ts`: include `manager: { select: { id, name, email, isActive } }` in `eventInclude`; update `listManagedEvents`, `createEvent`, `createTier`, and add `reassignEventManager`; update route role guards (`SUPER_ADMIN` for `POST /` and `PATCH /:id/manager`, `[SUPER_ADMIN, PANITIA]` for `GET /managed` and `POST /:id/tiers`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `Set-Location backend; npx vitest run tests/tiered-admin.test.ts tests/event-access.test.ts tests/session-security.test.ts tests/midtrans-routes.test.ts`
Expected: All PASS (adjust any mock fixtures in existing tests that return user/event rows without `isActive: true` or `managedBy`).

- [ ] **Step 5: Commit**

```bash
git add backend/src/utils/jwt.ts backend/src/middlewares/auth.ts backend/src/controllers/auth.controller.ts backend/src/schemas/event.schema.ts backend/src/controllers/event.controller.ts backend/src/routes/event.routes.ts backend/tests/
git commit -m "feat(auth,events): enforce SUPER_ADMIN event provisioning, managedBy scoping, and isActive checks"
```

---

### Task 3: Super Admin Organizer Management & Payment Reconciliation Monitor API

**Files:**
- Create: `backend/src/schemas/admin.schema.ts`
- Create: `backend/src/controllers/admin.controller.ts`
- Create: `backend/src/routes/admin.routes.ts`
- Modify: `backend/src/app.ts`
- Create: `backend/tests/admin-payments-organizers.test.ts`

**Interfaces:**
- Consumes: Task 2 `authenticate`, `authorizeRole(Role.SUPER_ADMIN, Role.PANITIA)`, `req.user`.
- Produces:
  - `GET /api/admin/organizers` (`SUPER_ADMIN`)
  - `POST /api/admin/organizers/:id/reset-password` (`SUPER_ADMIN`)
  - `POST /api/admin/organizers/:id/revoke-sessions` (`SUPER_ADMIN`)
  - `PATCH /api/admin/organizers/:id/status` (`SUPER_ADMIN`)
  - `GET /api/admin/payments` (`SUPER_ADMIN` | `PANITIA`)
  - `GET /api/admin/payments/summary` (`SUPER_ADMIN` | `PANITIA`)
  - Helper `classifyOrderChannel(order: { status: OrderStatus; totalAmount: number; paymentMethod: PaymentMethod | null }): 'FREE' | PaymentMethod | 'OTHER'`.

- [ ] **Step 1: Write failing tests in `backend/tests/admin-payments-organizers.test.ts`**

Test assertions:
- Organizer endpoints reject `PANITIA` (`403`) and refuse targeting `SUPER_ADMIN` or `PARTICIPANT` (`400`/`404`).
- `reset-password` hashes new password and updates `PANITIA` user; `revoke-sessions` increments `sessionVersion`; `status` toggles `isActive` without touching `scannerAccessCode`/`scannerSession` tables (Review Focus #2).
- `GET /api/admin/payments` for `SUPER_ADMIN` returns `adminFee` & `totalAmount`, supports `eventId`, `status`, `paymentMethod` (including `FREE` and `OTHER`), `needsReconciliation=true`, `search`, and pagination.
- `GET /api/admin/payments` for `PANITIA` scopes to `managedBy`, returns `403` when requesting another EO's `eventId`, and strictly omits `adminFee` and `totalAmount` from every order object (Review Focus #4).
- `GET /api/admin/payments/summary` classifies `PAID` + `totalAmount === 0` as `FREE`, non-null `paymentMethod` as its enum, and `PAID` + `totalAmount > 0` + `paymentMethod === null` (`credit_card`) as `OTHER` so `SUM(byPaymentMethod.count) === totals.paidOrders` and `SUM(byPaymentMethod.amount) === totals.organizerRevenue`; omits `grossRevenue`, `platformFeeRevenue`, `byEvent`, and `byPaymentMethod[].totalAmount` for `PANITIA` (Review Focus #4).

- [ ] **Step 2: Run test to verify it fails**

Run: `Set-Location backend; npx vitest run tests/admin-payments-organizers.test.ts`
Expected: FAIL (`404` routes not mounted).

- [ ] **Step 3: Implement `admin.schema.ts`, `admin.controller.ts`, `admin.routes.ts`, and mount `/api/admin` in `app.ts`**

- Implement `classifyOrderChannel` and exact DTO projection separating `SUPER_ADMIN` vs `PANITIA` fields per Spec §6.3.
- Mount `app.use('/api/admin', adminRoutes);` after `/api` `globalRateLimiter, productionOrigin` in `backend/src/app.ts`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `Set-Location backend; npx vitest run tests/admin-payments-organizers.test.ts`
Expected: All PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/schemas/admin.schema.ts backend/src/controllers/admin.controller.ts backend/src/routes/admin.routes.ts backend/src/app.ts backend/tests/admin-payments-organizers.test.ts
git commit -m "feat(admin): add organizer management and role-scoped payment reconciliation monitor API"
```

---

### Task 4: Temporary Gate Scanner Access Codes, Device Sessions & Venue-Safe Check-in API

**Files:**
- Create: `backend/src/utils/scannerCode.ts`
- Create: `backend/src/middlewares/scannerAuth.ts`
- Create: `backend/src/schemas/gate.schema.ts`
- Create: `backend/src/controllers/gate.controller.ts`
- Create: `backend/src/routes/gate.routes.ts`
- Modify: `backend/src/routes/event.routes.ts`
- Modify: `backend/src/routes/ticket.routes.ts`
- Modify: `backend/src/controllers/ticket.controller.ts`
- Modify: `backend/src/app.ts`
- Create: `backend/tests/scanner-gate.test.ts`

**Interfaces:**
- Consumes: Task 1 `ScannerAccessCode`/`ScannerSession`, Task 2 `SCANNER_COOKIE_NAME`, `getScannerCookieOptions`, `getClearScannerCookieOptions`, `authenticate`.
- Produces:
  - `scannerCode.ts`: `generateScannerCode(): { plainCode: string; codeHash: string; codeHint: string }`, `normalizeScannerCode(raw: string): string`, `hashOpaqueToken(raw: string): string`, `generateSessionToken(): { rawToken: string; tokenHash: string }`.
  - `scannerAuth.ts`: `req.checkinActor` (`{ type: 'SUPER_ADMIN' | 'PANITIA'; userId: string; actorName: string } | { type: 'SCANNER'; sessionId: string; eventId: string; actorName: string; expiresAt: Date }`), `authenticateScannerSession`, `authenticateCheckinActor`, `gateRedeemRateLimiter`, `checkinActorRateLimiter`.
  - Routes:
    - `GET/POST /api/events/:id/scanner-codes`
    - `PATCH /api/events/:id/scanner-codes/:codeId`
    - `POST /api/events/:id/scanner-codes/:codeId/revoke`
    - `POST /api/events/:id/scanner-sessions/:sessionId/revoke`
    - `POST /api/gate/redeem`, `GET /api/gate/session`, `POST /api/gate/logout`
    - `POST /api/tickets/checkin` (mounted outside IP-based `globalRateLimiter`, behind `productionOrigin` + `authenticateCheckinActor` + `checkinActorRateLimiter`).

- [ ] **Step 1: Write failing tests in `backend/tests/scanner-gate.test.ts`**

Test assertions:
- `generateScannerCode` produces `TXF-XXXX-XXXX` using only `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, `codeHash` is 64-char SHA-256 hex of normalized code, `codeHint` masks middle chars (`TXF-••••-XXXX`).
- `POST /api/events/:id/scanner-codes` enforces `SUPER_ADMIN` or owning `PANITIA` (`403` for other `PANITIA`), defaults window to `eventDate - 3h` .. `eventDate + 8h`, rejects duration `> 168h` or `expiresAt <= startsAt`, stores only `codeHash`, returns `plainCode` once, and supports `revokePrevious: true`.
- `POST /api/gate/redeem` accepts `{ code, staffName }` (case/hyphen-insensitive), locks code row (`FOR UPDATE`), rejects invalid/revoked (`401`), before `startsAt` (`403`), after `expiresAt` (`403`), at `maxDevices` (`409`), and on success sets `tixflow_scanner_token` HttpOnly cookie.
- `POST /api/tickets/checkin` works for:
  - `SUPER_ADMIN` (any event)
  - `PANITIA` (only `managedBy === userId`, `404` for foreign ticket)
  - `SCANNER` (only `event.id === session.eventId`, `404` for other event, records `checkedInByName` & `scannerSessionId`, updates `lastUsedAt`)
  - Coexisting `PARTICIPANT` `tixflow_token` + valid `tixflow_scanner_token` with `X-TixFlow-Actor: scanner` succeeds `200 OK` without clearing `tixflow_token` (Review Focus #1).
  - Suspended EO (`isActive = false`) does NOT break an active `SCANNER` session for that EO's event (Review Focus #2).
  - Expired window (`now > expiresAt`) or single-device revocation (`POST .../scanner-sessions/:sessionId/revoke`) returns `401` and clears `tixflow_scanner_token`, while device B on the same code still scans `200 OK` (Review Focus #3).
  - Revoking access code cascades revocation to all its active sessions.

- [ ] **Step 2: Run test to verify it fails**

Run: `Set-Location backend; npx vitest run tests/scanner-gate.test.ts`
Expected: FAIL on missing modules & routes.

- [ ] **Step 3: Implement `scannerCode.ts`, `scannerAuth.ts`, `gate.schema.ts`, `gate.controller.ts`, `gate.routes.ts`, and update `ticket.controller.ts`, `ticket.routes.ts`, `event.routes.ts`, `app.ts`**

- In `app.ts`, mount `POST /api/tickets/checkin` (or dedicated checkin route before `globalRateLimiter`, still behind `productionOrigin`!) so venue Wi-Fi scanners hit `checkinActorRateLimiter` (`600/15m` per `scanner:<sessionId>` / `user:<userId>`) instead of the 300/15m IP limiter, while keeping `POST /api/gate/redeem` on `gateRedeemRateLimiter` (`10` failed attempts / 15m per IP, `skipSuccessfulRequests: true`).
- In `ticket.controller.ts`, branch the `FOR UPDATE OF e` query and `eventScope` cleanly across `SUPER_ADMIN`, `PANITIA` (`managedBy`), and `SCANNER` (`id: actor.eventId`), and persist `checkedInByName` + `scannerSessionId`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `Set-Location backend; npx vitest run tests/scanner-gate.test.ts tests/event-access.test.ts`
Expected: All PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/utils/scannerCode.ts backend/src/middlewares/scannerAuth.ts backend/src/schemas/gate.schema.ts backend/src/controllers/gate.controller.ts backend/src/routes/gate.routes.ts backend/src/routes/event.routes.ts backend/src/routes/ticket.routes.ts backend/src/controllers/ticket.controller.ts backend/src/app.ts backend/tests/scanner-gate.test.ts
git commit -m "feat(gate): add hashed time-limited scanner codes, device sessions, and venue-safe check-in"
```

---

### Task 5: Backend Checkpoint — Swagger OpenAPI Sync & Full Backend Verification

**Files:**
- Modify: `backend/src/docs/swagger.ts`

**Interfaces:**
- Consumes: All backend endpoints from Tasks 2–4.
- Produces: Synchronized OpenAPI 3.0.3 spec documenting `/api/admin/*`, `/api/gate/*`, `/api/events/:id/scanner-codes*`, `PATCH /api/events/:id/manager`, and updated `POST /api/events` / `POST /api/tickets/checkin`.

- [ ] **Step 1: Update `backend/src/docs/swagger.ts`**

Add tags `Admin` and `Gate Scanner`, document all new/updated endpoints, request bodies, and role requirements.

- [ ] **Step 2: Run full backend verification checkpoint**

Run: `Set-Location backend; npm run typecheck; npm test; npm run build`
Expected: `typecheck` exit 0, ALL Vitest test suites PASS (0 failures), `tsc` build exit 0.

- [ ] **Step 3: Commit**

```bash
git add backend/src/docs/swagger.ts
git commit -m "docs(swagger): document SUPER_ADMIN, payment monitor, and gate scanner endpoints"
```

---

### Task 6: Frontend Types, API Client & Role/Navigation Updates

**Files:**
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/components/StatusBadge.tsx`
- Modify: `frontend/src/components/StateViews.tsx`
- Modify: `frontend/src/components/Navbar.tsx`
- Modify: `frontend/src/app/login/page.tsx`
- Modify: `frontend/src/app/admin/scan/page.tsx`

**Interfaces:**
- Consumes: Backend REST endpoints from Tasks 2–4.
- Produces:
  - `Role = 'PARTICIPANT' | 'PANITIA' | 'SUPER_ADMIN'`
  - `EventManagerSummary`, `OrganizerAccountItem`, `AdminPaymentItem`, `AdminPaymentSummary`, `ScannerAccessCodeItem`, `ScannerSessionItem`, `GateSessionInfo`
  - `adminApi` (`listOrganizers`, `resetOrganizerPassword`, `revokeOrganizerSessions`, `setOrganizerStatus`, `listPayments`, `paymentSummary`)
  - `scannerCodesApi` (`list`, `create`, `update`, `revokeCode`, `revokeSession`)
  - `gateApi` (`redeem`, `session`, `logout`, `checkin`)
  - Updated `eventsApi.create` & `eventsApi.reassignManager`.

- [ ] **Step 1: Extend `frontend/src/types/api.ts` and `frontend/src/lib/api.ts`**

Add all typed contracts matching Spec §6 verbatim (`adminFee`/`totalAmount` optional on `AdminPaymentItem`, `grossRevenue`/`platformFeeRevenue`/`byEvent` optional on `AdminPaymentSummary`). In `gateApi.checkin(ticketCode)`, send `headers: { 'X-TixFlow-Actor': 'scanner' }`.

- [ ] **Step 2: Update `StatusBadge.tsx`, `StateViews.tsx`, `Navbar.tsx`, `login/page.tsx`, and `admin/scan/page.tsx`**

- `RoleBadge`: display `DEVELOPER` for `SUPER_ADMIN`, `ADMIN EVENT` for `PANITIA`, `PENONTON` for `PARTICIPANT`.
- `RoleGuardNotice`: accept `requiredRole: 'PARTICIPANT' | 'PANITIA' | 'ADMIN'` (where `'ADMIN'` covers `PANITIA` & `SUPER_ADMIN`).
- `Navbar.tsx`: show `Dashboard` & `Scan QR` when `user?.role === 'PANITIA' || user?.role === 'SUPER_ADMIN'`.
- `login/page.tsx`: redirect both `PANITIA` and `SUPER_ADMIN` to `/admin/dashboard`; add subtle link below form *"Petugas Scan Hari-H? Masuk pakai Kode Akses →"* pointing to `/gate`.
- `admin/scan/page.tsx`: allow `SUPER_ADMIN` and `PANITIA`; display `checkedInByName` in check-in outcome details when present.

- [ ] **Step 3: Verify frontend typecheck**

Run: `Set-Location frontend; npm run typecheck`
Expected: Exit 0 with zero TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/types/api.ts frontend/src/lib/api.ts frontend/src/components/StatusBadge.tsx frontend/src/components/StateViews.tsx frontend/src/components/Navbar.tsx frontend/src/app/login/page.tsx frontend/src/app/admin/scan/page.tsx
git commit -m "feat(frontend): add SUPER_ADMIN types, admin/gate API clients, and navigation updates"
```

---

### Task 7: Modular Adaptive Admin Dashboard (`SUPER_ADMIN` & `PANITIA`) + Mobile-First `/gate` Page

**Files:**
- Create: `frontend/src/components/admin/CreateEventWithAdminModal.tsx`
- Create: `frontend/src/components/admin/ReassignManagerModal.tsx`
- Create: `frontend/src/components/admin/OrganizerAccountsPanel.tsx`
- Create: `frontend/src/components/admin/PaymentMonitorPanel.tsx`
- Create: `frontend/src/components/admin/ScannerCodesPanel.tsx`
- Modify: `frontend/src/app/admin/dashboard/page.tsx`
- Create: `frontend/src/app/gate/page.tsx`

**Interfaces:**
- Consumes: Task 6 `adminApi`, `scannerCodesApi`, `gateApi`, `eventsApi`, `QrScannerPanel`, Warm Obsidian/Cream CSS tokens.
- Produces:
  - Adaptive `/admin/dashboard` with tabs: `SUPER_ADMIN` (`Event & Katalog`, `Akun Admin Event`, `Monitor Pembayaran`, `Kode Scanner`) and `PANITIA` (`Event Saya`, `Transaksi Event`, `Kode Scanner`).
  - Public mobile-first `/gate` page for temporary Hari-H scanner staff.

- [ ] **Step 1: Build `CreateEventWithAdminModal.tsx`, `ReassignManagerModal.tsx`, and `OrganizerAccountsPanel.tsx`**

- `CreateEventWithAdminModal`: 1 modal form with event fields + Admin Event section defaulting to **"Buat Akun Admin Event Baru"** (`Nama`, `Email`, `Password` + 1-click random password generator & copy credentials summary), plus optional toggle **"Tugaskan ke Akun EO yang Ada"**.
- `ReassignManagerModal`: allows `SUPER_ADMIN` to switch an existing event's manager to another active `PANITIA` or create a fresh one atomically.
- `OrganizerAccountsPanel`: lists all `PANITIA` accounts with `AKTIF`/`NONAKTIF` badge, managed event list, **Reset Password** modal, **Cabut Sesi** button, and **Nonaktifkan / Aktifkan** toggle (explaining clearly that active Hari-H gate scanners remain unaffected).

- [ ] **Step 2: Build `PaymentMonitorPanel.tsx` and `ScannerCodesPanel.tsx`**

- `PaymentMonitorPanel`:
  - KPI cards adapting to role (`SUPER_ADMIN`: Total Bruto, Hak EO, Biaya Layanan Platform, Lunas / Perlu Rekonsiliasi; `PANITIA`: Total Hak EO, Transaksi Lunas, Menunggu Bayar, Perlu Rekonsiliasi — never displaying platform fee/gross fields).
  - Channel breakdown strip (`GoPay`, `QRIS`, `BCA VA`, `Mandiri VA`, `BNI VA`, `OVO`, `Gratis`, `Lainnya`).
  - Filter bar (Event selector for `SUPER_ADMIN` or multi-event `PANITIA`, Status, Kanal Bayar, toggle *Perlu Rekonsiliasi*, search box) + responsive transaction list/table showing `orderCode`, buyer, event/tier, channel + raw `providerPaymentType`, Midtrans `providerTransactionId`/`paymentRef`, `reconciliationNote` alert, timestamps, and pagination.
  - Per-event breakdown table for `SUPER_ADMIN` when viewing "Semua Event".
- `ScannerCodesPanel`:
  - Event selector, **Buat Kode Baru** form (`startsAt`, `expiresAt` prefilled `eventDate - 3h` .. `+ 8h`, `maxDevices` default 20, optional `label`, checkbox *"Cabut kode lama"*).
  - Highlighted one-time reveal card showing `TXF-XXXX-XXXX` with **Salin Kode** and **Salin Link `/gate`** buttons.
  - List of codes with status badge (`AKTIF`/`TERJADWAL`/`BERAKHIR`/`DICABUT`), **Perpanjang Waktu** quick control, **Cabut Kode** button, and live **Perangkat Petugas Aktif** list (`staffName`, masuk, terakhir scan) with per-device **Cabut** button.

- [ ] **Step 3: Refactor `frontend/src/app/admin/dashboard/page.tsx` to integrate adaptive tabs**

- Allow both `SUPER_ADMIN` and `PANITIA` (using `RoleGuardNotice` `'ADMIN'`).
- Hide *"Buat Konser Baru"* button for `PANITIA`; show it for `SUPER_ADMIN` opening `CreateEventWithAdminModal`, and show event manager badge + *"Ganti EO"* action on event cards for `SUPER_ADMIN`.
- Wire left icon rail and top tab bar to switch cleanly between tabs (`events`, `organizers` [Super Admin], `payments`, `scanners`).

- [ ] **Step 4: Build mobile-first `frontend/src/app/gate/page.tsx`**

- On mount, call `gateApi.session()`; if valid, render active scanner workspace; if `401`, render clean centered mobile-first redeem card (`Kode Akses` auto-uppercase + `Nama Petugas`, NO Gate field).
- Active workspace: compact event header (`title`, `location`, `Petugas: <staffName>`, `Aktif s/d <time>`), **Keluar** button, `QrScannerPanel` calling `gateApi.checkin(code)` (using `X-TixFlow-Actor: scanner`), high-contrast valid/rejected banner, and session scan log; if check-in returns `401` (expired/revoked mid-shift), automatically transition back to redeem screen with clear error banner.

- [ ] **Step 5: Verify frontend typecheck & production build**

Run: `Set-Location frontend; npm run typecheck; $env:NEXT_PUBLIC_API_URL='same-origin'; $env:BACKEND_API_URL='https://tixflow-backend-two.vercel.app'; npm run build`
Expected: `tsc --noEmit` exit 0 and `next build` succeeds with `/gate` compiled and zero warnings.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/admin/ frontend/src/app/admin/dashboard/page.tsx frontend/src/app/gate/page.tsx
git commit -m "feat(frontend): build modular SUPER_ADMIN/PANITIA dashboard, payment monitor, and mobile-first /gate scanner"
```

---

### Task 8: Final Verification, UTF-8 Integrity, Docs Sync & Live Neon Migration Prep

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: Completed Tasks 1–7.
- Produces: Synchronized `README.md` (updated RBAC table, migration #8, `/gate` workflow, `admin:provision` command) and verified full-stack green build.

- [ ] **Step 1: Update `README.md`**

Document the 3-tier access model (`SUPER_ADMIN`, `PANITIA`, `PARTICIPANT`, `/gate` temporary scanner), migration #8, new `/api/admin/*` and `/api/gate/*` routes, and `npm run admin:provision` for bootstrapping Super Admin safely on Neon.

- [ ] **Step 2: Run full end-to-end verification suite**

Run:
1. Strict UTF-8 scan across `backend/src`, `backend/prisma`, `backend/tests`, `frontend/src`, `docs/`.
2. `Set-Location backend; npm run typecheck; npm test; npm run build`
3. `Set-Location frontend; npm run typecheck; $env:NEXT_PUBLIC_API_URL='same-origin'; $env:BACKEND_API_URL='https://tixflow-backend-two.vercel.app'; npm run build`
Expected: 0 UTF-8 issues, 100% backend tests passing, backend & frontend builds exit 0.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: document tiered access system, payment monitor, and /gate scanner workflow"
```
