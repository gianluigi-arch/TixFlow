# Stage 2: seat validation and session revocation

## Deployment

Run `npx prisma migrate deploy` and `npx prisma generate` from backend before starting the updated API. Migration `20261230000000_session_revocation` adds `users.session_version` and a PostgreSQL trigger that increments it on role/password changes. Deploy API changes together; do not keep old API instances serving traffic after migration. No production database has been migrated by this task.

JWTs issued before this change lack a session version and are rejected: users must sign in again. Logout revokes all sessions at the current version, across devices; replaying an old logout cannot revoke sessions issued after that logout. The API checks the database on every authenticated request and fails closed on database errors. Requests already authorized before revocation may finish; revocation applies at the next authentication check. Database availability is now required for authenticated endpoints.

## Inventory behavior

Backend derives allowed seats from database event title, venue, tier prices and total quotas using the current UI layout rules. No client-provided layout, tier price or inventory is trusted. Seated events require one valid seat for one ticket; general admission rejects seat numbers and retains quantities 1–4. Historical pending orders are checked again before issuing tickets; invalid ones can still be cancelled or expired. Existing issued tickets are not rewritten.

An event lock serializes order creation and tier configuration. Seated event tiers cannot be added after any order or ticket exists; current stadium layouts support up to three tiers. Equal-price tiers use ID ordering consistently in API and UI. This preserves the existing generated-layout architecture; future venue/layout editing should introduce an explicit persisted inventory and migration workflow instead of modifying live event metadata directly.

## Verification

- `npm test`: 66 tests, including UI/backend seat parity for GBK/JIS/Madya/ICE BSD/fallback venues with 1–3 tiers, current/legacy/revoked JWTs and database failures.
- Backend and frontend TypeScript checks passed.
- All five migrations applied successfully on isolated PostgreSQL 16.
- `npm run test:stage2`: real PostgreSQL tests for invalid seats, no quota mutation on rejection, normalized seats, concurrent hold/payment, cancellation, layout freeze, legacy invalid orders, role/password trigger and logout.
- `npm run test:concurrency`: ten requests for one quota produce one order; concurrent payment produces one ticket; two check-ins produce one success.

Integration scripts require an isolated database. Stage 2 script requires database name `tixflow_stage2`, `NODE_ENV=test`, and `PAYMENT_SIMULATION=true`; run it on a fresh migrated test database. Never point these scripts at production. No production data or existing demo accounts were changed.
