# Stage 4: event-scoped staff access and production security guardrails

## Event ownership and staff access

`Event.createdBy` is enforced as the ownership boundary for promoter (`PANITIA`) actions:

- `GET /api/events/managed` (`PANITIA` only) returns only events where `createdBy` matches the authenticated user. The public catalog (`GET /api/events`) remains accessible without authentication.
- `POST /api/events/:id/tiers` locks the event row (`FOR UPDATE`) and verifies `event.createdBy === req.user.userId` before any tier mutation (`403` otherwise).
- `POST /api/tickets/checkin` locks the owning event row (`FOR UPDATE OF e`) in `event -> ticket` lock order and scopes both the atomic `VALID -> USED` update and subsequent status read to `tier.event.createdBy === req.user.userId`. Tickets from other organizers are never mutated and return `404` without disclosing ticket status or attendee PII.
- Frontend `/admin/dashboard` loads promoter concerts via `eventsApi.managed()` (`/api/events/managed`), and `/admin/scan` reflects event-owned access control.

## Production configuration guardrails

- `backend/src/config/envSchema.ts` validates environment configuration at startup (`backend/docker-entrypoint.sh` checks `dist/config/env.js` before running migrations) without printing secret values or connection URLs in error messages.
- When `NODE_ENV=production`, startup fails fast if:
  - `JWT_SECRET` is shorter than 32 characters or matches demo/placeholder patterns.
  - `DATABASE_URL` lacks a non-default PostgreSQL password of at least 16 characters.
  - `CORS_ORIGIN` is not a single exact `https://` origin (no path or wildcard).
  - `COOKIE_SECURE=false`, `PAYMENT_SIMULATION=true`, or `ALLOW_DEMO_SEED=true`.
  - `TRUST_PROXY_CIDRS` contains invalid entries or wildcards (`0.0.0.0/0`, `::/0`, `true`). By default no proxy is trusted (`[]`).
- `backend/src/utils/jwt.ts` always enforces `Secure`, `HttpOnly`, and `SameSite=Lax` cookies in production regardless of `COOKIE_SECURE`.
- `backend/src/middlewares/productionOrigin.ts` requires `Origin === CORS_ORIGIN` on non-`GET`/`HEAD`/`OPTIONS` requests under `/api` in production (`403` otherwise) to block cross-origin cookie CSRF. Note: when integrating a real server-to-server payment provider webhook in the future, mount the webhook route outside/before `productionOrigin` with provider HMAC signature verification.
- `frontend/Dockerfile` fails the image build when `DEPLOYMENT_ENV=production` and `NEXT_PUBLIC_API_URL` is not an exact `https://` origin.

## Compose and environment split

- `docker-compose.yml` is hardened for production: requires explicit secrets/origins (see `.env.production.example`), places `db` on an `internal: true` network without exposing PostgreSQL to the host, binds `backend` and `frontend` to `127.0.0.1` behind a TLS reverse proxy, and fixes `COOKIE_SECURE=true`, `PAYMENT_SIMULATION=false`, and `ALLOW_DEMO_SEED=false`.
- `docker-compose.dev.yml` is separated for local development only (`NODE_ENV=development`, local `http://localhost:3000` / `http://localhost:4000`, `127.0.0.1` bindings).

## Verification

- `npm test` (backend): 102/102 tests passed across 8 test suites, including `tests/event-access.test.ts` (5 tests) and `tests/production-config.test.ts` (26 tests).
- Backend and frontend TypeScript checks (`npm run typecheck`) passed.
- **Not yet run in this offline pass (Docker/WSL2 stopped):**
  - PostgreSQL integration regression: `npm run test:stage4` against an isolated migrated database named `tixflow_stage4` with `NODE_ENV=test`, `PAYMENT_SIMULATION=true`, and a test `JWT_SECRET`. Never point it at application/production data.
  - Docker Compose validation: `docker compose -f docker-compose.dev.yml config` and `docker compose -f docker-compose.yml config` (with required production env vars set).
