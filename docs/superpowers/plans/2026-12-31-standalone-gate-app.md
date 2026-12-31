# Standalone Gate Scanner App (`gate-app/`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract the Hari-H gate QR scanner into a dedicated, lightweight Next.js 15 web app (`gate-app/`) deployable to its own free Vercel domain (`tixflow-gate.vercel.app`), backed by strict `GATE_ORIGIN` endpoint isolation on the existing Express API and clean removal of the scanner UI from the main storefront (`frontend/`).

**Architecture:** `gate-app/` runs as a standalone Next.js 15 App Router project (port `3001` locally, separate Vercel project in production) that proxies `/api/:path*` same-origin to `BACKEND_API_URL` so the existing `tixflow_scanner_token` (`HttpOnly; Secure; SameSite=Lax`) cookie works reliably on iOS Safari and Android Chrome. The backend adds an optional `GATE_ORIGIN` exact-origin env var allowed in `cors()` and scoped in `productionOrigin` strictly to `/api/gate/*` and `/api/tickets/checkin`. The main `frontend/` removes `/gate` from `/login`, points `ScannerCodesPanel` copy links to `NEXT_PUBLIC_GATE_APP_URL`, and replaces `/gate` with a lightweight redirect.

**Tech Stack:** TypeScript, Express, Zod, Vitest, Supertest, Next.js 15.3, React 19, Tailwind CSS 3.4, `html5-qrcode`, `lucide-react`, Vercel.

**Spec:** `docs/superpowers/specs/2026-12-31-standalone-gate-app-design.md`

## Global Constraints

- Zero database migrations or schema changes (keep 8/8 Neon migrations untouched).
- Zero changes to `/api/gate/*` or `/api/tickets/checkin` payload contracts.
- Gate redeem form accepts ONLY **Kode Akses (`TXF-XXXX-XXXX`, `autoCapitalize="characters"`, `spellCheck={false}`)** and **Nama Petugas** — no Gate input field.
- `gate-app/` must contain zero storefront navigation (no catalog, no participant login/register, no main Navbar/Footer).
- Preserve Warm Obsidian Dark (`#121110`/`#1B1A18`) and Warm Cream Light (`#F3EEE8`/`#FFFDF9`) semantic token DNA and load fonts via Google Fonts `<link>` stylesheet in `layout.tsx` (immune to Next.js 15.3 `@next/font/google` bug).
- Keep `ALLOW_DEMO_SEED=false`, `PAYMENT_SIMULATION=false`, and `COOKIE_SECURE=true` enforced in production; all text files strict UTF-8.

## Review Focus

1. Empty string `GATE_ORIGIN=""` in `.env` or Vercel environment must normalize to `undefined` rather than failing startup validation — pinned in Task 1 tests.
2. Path tricks from `GATE_ORIGIN` (`POST /api/gate/../auth/logout`, `POST /api/gate-evil`, `POST /api/tickets/checkin-other`) must be rejected `403` by `productionOrigin` — pinned in Task 1 tests.
3. Unmounting `QrScannerPanel` (logout or `401` mid-camera-init) while `scanner.start()` is in-flight must stop and clear the stream cleanly — pinned in Task 2.
4. Trailing slashes in `NEXT_PUBLIC_GATE_APP_URL` (e.g. `https://tixflow-gate.vercel.app/`) must never produce double slashes `//?code=...` — pinned in Task 3.
5. Whitespace/lowercase `?code= txf-8k2m-9p4q ` query param in `gate-app` must trim and uppercase cleanly without breaking existing session restoration — pinned in Task 2.

---

### Task 1: Backend `GATE_ORIGIN` Validation, CORS & Route-Scoped `productionOrigin`

**Files:**
- Modify: `backend/src/config/envSchema.ts`
- Modify: `backend/src/middlewares/productionOrigin.ts`
- Modify: `backend/src/app.ts`
- Modify: `backend/.env.example`
- Modify: `.env.production.example`
- Test: `backend/tests/production-config.test.ts`

**Interfaces:**
- Consumes: `exactOrigin(value: string): boolean` in `backend/src/config/envSchema.ts`, `env` in `backend/src/config/env.ts`.
- Produces:
  - `env.GATE_ORIGIN?: string` (normalized: empty/whitespace string → `undefined`, validated via `exactOrigin`, must start with `https://` when `NODE_ENV === 'production'`).
  - `isGateAllowedPath(path: string): boolean` exported from `backend/src/middlewares/productionOrigin.ts` returning `true` ONLY for normalized `/api/gate/...` (strictly `/api/gate/` prefix or exact `/api/gate`) and exact `/api/tickets/checkin`.
  - Dynamic `cors({ origin })` in `backend/src/app.ts` allowing `env.CORS_ORIGIN` and (when set) `env.GATE_ORIGIN`.

- [ ] **Step 1: Write failing tests in `backend/tests/production-config.test.ts`**

Add tests covering:
- `parseEnvironment` accepts `GATE_ORIGIN: 'https://gate.example.com'` in production and treats `GATE_ORIGIN: ''` / `'   '` as `undefined`.
- `parseEnvironment` rejects unsafe `GATE_ORIGIN` values in production: `'http://localhost:3001'`, `'*'`, `'https://gate.example.com/path'`, `'https://gate.example.com/'`, `'https://*.example.com'`.
- `parseEnvironment` allows `GATE_ORIGIN: 'http://localhost:3001'` in `NODE_ENV: 'development'`.
- `productionOrigin` in production when `env.GATE_ORIGIN = 'https://gate.example.com'`:
  - Allows `POST /api/gate/redeem`, `POST /api/gate/logout`, `POST /api/tickets/checkin` from `Origin: https://gate.example.com`.
  - Rejects `403` for `POST /api/auth/logout`, `POST /api/orders`, `POST /api/admin/organizers`, `POST /api/gate/../auth/logout`, `POST /api/gate-evil`, and `POST /api/tickets/checkin-other` from `Origin: https://gate.example.com`.
- Real Express `supertest(app)` test confirming `POST /api/gate/logout` with `Origin: https://gate.example.com` returns `200` with `Access-Control-Allow-Origin: https://gate.example.com`, while `POST /api/auth/logout` with `Origin: https://gate.example.com` returns `403`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run tests/production-config.test.ts`
Expected: FAIL (`GATE_ORIGIN` not parsed on `env`, `POST /api/gate/logout` from `GATE_ORIGIN` returns `403` and no CORS header).

- [ ] **Step 3: Implement `GATE_ORIGIN` in `envSchema.ts`, `productionOrigin.ts`, `app.ts`, and env examples**

- In `backend/src/config/envSchema.ts`:
  - Add `GATE_ORIGIN: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : typeof v === 'string' ? v.trim() : v), z.string().refine(exactOrigin, 'GATE_ORIGIN must be one exact HTTP(S) origin, without path or wildcard').optional())`.
  - In `superRefine` under `NODE_ENV === 'production'`: if `config.GATE_ORIGIN && !config.GATE_ORIGIN.startsWith('https://')`, add issue `'Production requires an HTTPS gate origin'`.
- In `backend/src/middlewares/productionOrigin.ts`:
  - Export `isGateAllowedPath(rawUrl: string): boolean` that parses pathname without query string (`rawUrl.split('?')[0]`), rejects any `'..'` or `'//'` segment, and returns `true` only when `pathname === '/api/tickets/checkin' || pathname.startsWith('/api/gate/')`.
  - In `productionOrigin`: compute `origin = req.get('Origin')`. Allow when `origin === env.CORS_ORIGIN`, or when `Boolean(env.GATE_ORIGIN) && origin === env.GATE_ORIGIN && isGateAllowedPath(req.originalUrl || req.path)`. Otherwise pass `new AppError(403, 'Origin tidak diizinkan.')`.
- In `backend/src/app.ts`:
  - Update `cors` `origin` callback to allow `!origin` (same-origin/server-to-server) or `origin === env.CORS_ORIGIN` or `(Boolean(env.GATE_ORIGIN) && origin === env.GATE_ORIGIN)`.
- Document optional `GATE_ORIGIN` in `backend/.env.example` (`GATE_ORIGIN=http://localhost:3001`) and `.env.production.example` (`# GATE_ORIGIN=https://tixflow-gate.vercel.app`).

- [ ] **Step 4: Run full backend verification**

Run: `cd backend && npm run typecheck && npm test && npm run build`
Expected: `tsc --noEmit` exits `0`, all Vitest tests pass (`144+` green, 0 failures), `npm run build` exits `0`.

- [ ] **Step 5: Commit**

```bash
git add backend/src/config/envSchema.ts backend/src/middlewares/productionOrigin.ts backend/src/app.ts backend/tests/production-config.test.ts backend/.env.example .env.production.example
git commit -m "feat(backend): support route-scoped GATE_ORIGIN for standalone gate app"
```

---

### Task 2: Scaffold & Build Standalone `gate-app/` (Next.js 15 Mobile-First Scanner)

**Files:**
- Create: `gate-app/package.json`
- Create: `gate-app/tsconfig.json`
- Create: `gate-app/next.config.ts`
- Create: `gate-app/tailwind.config.ts`
- Create: `gate-app/postcss.config.mjs`
- Create: `gate-app/.env.example`
- Create: `gate-app/.gitignore`
- Create: `gate-app/src/app/globals.css`
- Create: `gate-app/src/app/layout.tsx`
- Create: `gate-app/src/app/manifest.ts`
- Create: `gate-app/src/app/icon.svg`
- Create: `gate-app/src/lib/gateApi.ts`
- Create: `gate-app/src/components/GateHeader.tsx`
- Create: `gate-app/src/components/QrScannerPanel.tsx`
- Create: `gate-app/src/app/page.tsx`

**Interfaces:**
- Consumes: Backend routes via same-origin `/api/*` rewrite:
  - `POST /api/gate/redeem` `{ code: string, staffName: string }` → `{ data: { session: GateSessionInfo } }`
  - `GET /api/gate/session` → `{ data: { session: GateSessionInfo } }`
  - `POST /api/gate/logout` → `{ message: string }`
  - `POST /api/tickets/checkin` (with header `X-TixFlow-Actor: scanner`) `{ ticketCode: string }` → `{ message: string, data: { ticket: GateTicketInfo } }`
- Produces: Deployable standalone Next.js 15 app in `gate-app/` listening on `:3001` in dev (`npm run dev`), accepting `?code=TXF-XXXX-XXXX` at `/`, exposing `npm run typecheck` and `npm run build`.

- [ ] **Step 1: Create `gate-app/` project config & dependencies**

Create `package.json` (`next@^15.3.0`, `react@^19.0.0`, `react-dom@^19.0.0`, `html5-qrcode@^2.3.8`, `lucide-react@^0.475.0`; devDeps: `@types/node`, `@types/react`, `@types/react-dom`, `autoprefixer`, `postcss`, `tailwindcss@^3.4.17`, `typescript@^5.8.2`; scripts: `dev: next dev -p 3001`, `build: next build`, `start: next start -p 3001`, `typecheck: tsc --noEmit`), `tsconfig.json`, `tailwind.config.ts`, `postcss.config.mjs`, `.gitignore`, `.env.example`, and `next.config.ts` (rewriting `/api/:path*` → `${BACKEND_API_URL || 'http://localhost:4000'}/api/:path*` when `BACKEND_API_URL` is set or in non-production).

- [ ] **Step 2: Install `gate-app/` dependencies**

Run: `cd gate-app && npm install`
Expected: Clean install with `0` errors and `node_modules` created.

- [ ] **Step 3: Implement styling, layout, PWA manifest, and `gateApi.ts`**

- `src/app/globals.css`: Warm Obsidian Dark (`:root`) & Warm Cream Light (`html[data-theme='light']`) semantic variables matching TixFlow tokens + font variables (`--font-display`, `--font-sans`, `--font-mono`).
- `src/app/layout.tsx`: Google Fonts `<link>` stylesheet (`Barlow Condensed`, `DM Sans`, `JetBrains Mono`), zero-flash inline theme script (`tixflow_gate_theme`), metadata *TixFlow Gate — Scanner Hari-H*, no main storefront Navbar/Footer.
- `src/app/manifest.ts` & `src/app/icon.svg`: PWA manifest (`name: 'TixFlow Gate Scanner'`, `short_name: 'TixFlow Gate'`, `display: 'standalone'`, `background_color: '#121110'`, `theme_color: '#121110'`).
- `src/lib/gateApi.ts`: Typed `GateApiError`, `GateSessionInfo`, `GateTicketInfo`, `formatGateDate`, and `gateApi` (`redeem`, `session`, `logout`, `checkin` with `credentials: 'include'` and `'X-TixFlow-Actor': 'scanner'`).

- [ ] **Step 4: Implement `GateHeader.tsx`, `QrScannerPanel.tsx`, and `page.tsx`**

- `src/components/GateHeader.tsx`: Compact sticky top bar with **TixFlow Gate** badge, Warm Dark/Light toggle button, and (when `session` is present) **Keluar** button — zero links to main catalog.
- `src/components/QrScannerPanel.tsx`:
  - `mountedRef` + `startSeqRef` guard: if component unmounts or `stopCamera` is called while `scanner.start()` is in-flight, immediately call `scanner.stop()` and `scanner.clear()` so camera stream never leaks.
  - Compact mobile viewport framing (`aspect-square max-h-[300px] sm:aspect-video sm:max-h-[340px]`), `facingMode: 'environment'`, 2.5s same-code debounce, manual UUID input fallback.
- `src/app/page.tsx`:
  - Reads `?code=` via `useSearchParams()`, trims and uppercases (`initialCode.trim().toUpperCase()`), pre-fills Kode Akses input (`autoCapitalize="characters"`, `spellCheck={false}`, `autoComplete="off"`).
  - Form has ONLY **Kode Akses Scanner** and **Nama Petugas** (explicitly no Gate input).
  - After redeem/session restore: compact staff + event + expiry banner, `QrScannerPanel`, vivid green/red **Hasil Validasi Terakhir** card (triggers subtle `navigator.vibrate?.(60)` on valid or `[80, 50, 80]` on rejected if available), and **Riwayat Scan (20 terakhir)** list. Handles `401` mid-shift by locking back to redeem screen with clear message, and catches offline logout errors cleanly.

- [ ] **Step 5: Verify `gate-app/` typecheck and production build**

Run: `cd gate-app && npm run typecheck && npm run build`
Expected: `tsc --noEmit` exits `0`, `next build` exits `0` with `/` and `/manifest.webmanifest` built cleanly and 0 warnings/errors.

- [ ] **Step 6: Commit**

```bash
git add gate-app
git commit -m "feat(gate-app): create standalone mobile-first Hari-H QR scanner app"
```

---

### Task 3: Clean Up Main `frontend/` & Point Links to `NEXT_PUBLIC_GATE_APP_URL`

**Files:**
- Create: `frontend/src/lib/gateUrl.ts`
- Modify: `frontend/src/app/login/page.tsx`
- Modify: `frontend/src/components/admin/ScannerCodesPanel.tsx`
- Modify: `frontend/src/app/gate/page.tsx`
- Modify: `frontend/.env.example`

**Interfaces:**
- Produces: `buildGateAppUrl(code?: string): string | null` in `frontend/src/lib/gateUrl.ts` — reads `process.env.NEXT_PUBLIC_GATE_APP_URL`, strips trailing slashes, falls back to `'http://localhost:3001'` only when running on `localhost` in dev, and appends `/?code=<encoded>` cleanly without double slashes.
- Consumes: `buildGateAppUrl` in `ScannerCodesPanel.tsx` and `frontend/src/app/gate/page.tsx`.

- [ ] **Step 1: Add `frontend/src/lib/gateUrl.ts`**

Implement `normalizeGateBaseUrl(raw?: string): string | null` (strips whitespace & trailing `/`, validates `http://` or `https://`) and `buildGateAppUrl(code?: string): string | null`.

- [ ] **Step 2: Remove `/gate` box from `frontend/src/app/login/page.tsx`**

Remove the *"Petugas scan gerbang Hari-H? Masuk pakai Kode Akses"* card so the main login page stays exclusively for participants & organizers.

- [ ] **Step 3: Update `frontend/src/components/admin/ScannerCodesPanel.tsx`**

- Replace `${window.location.origin}/gate?code=...` with `buildGateAppUrl(revealedCode)` (showing an inline warning/disabled state if `NEXT_PUBLIC_GATE_APP_URL` is missing in production, or copying `https://<domain-gate>/?code=...` when set).
- Update subtitle copy and button label from `Salin Link /gate` to `Salin Link Web Gate`, plus show the target gate URL preview cleanly.

- [ ] **Step 4: Replace `frontend/src/app/gate/page.tsx` with lightweight redirect**

Remove the scanner workspace and `QrScannerPanel` import from `frontend/src/app/gate/page.tsx`. If `buildGateAppUrl(code)` resolves, immediately redirect via `window.location.replace(targetUrl)` (showing a brief "Mengarahkan ke Web Gate Scanner..." link fallback). If unset, display a clean minimal card instructing staff to use the dedicated Gate Scanner link provided by the Event Admin (no scanner UI on main web).

- [ ] **Step 5: Update `frontend/.env.example` and verify `frontend/` build**

Add `NEXT_PUBLIC_GATE_APP_URL=http://localhost:3001` to `frontend/.env.example`.
Run: `cd frontend && npm run typecheck && npm run build`
Expected: `tsc --noEmit` exits `0` and `next build` exits `0` with 0 errors.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/gateUrl.ts frontend/src/app/login/page.tsx frontend/src/components/admin/ScannerCodesPanel.tsx frontend/src/app/gate/page.tsx frontend/.env.example
git commit -m "refactor(frontend): decouple main storefront from standalone gate app"
```

---

### Task 4: Whole-Repo Verification, UTF-8 Check & `README.md` Sync

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: Final paths & env vars from Tasks 1–3 (`GATE_ORIGIN`, `NEXT_PUBLIC_GATE_APP_URL`, `gate-app/`).

- [ ] **Step 1: Update `README.md` for the 3-app architecture**

Document `gate-app/` (port `:3001` local, Vercel project `tixflow-gate` production), `GATE_ORIGIN` on `tixflow-backend`, and `NEXT_PUBLIC_GATE_APP_URL` on `tixflow` main frontend.

- [ ] **Step 2: Run full verification across all 3 packages + strict UTF-8 check**

Run:
- `cd backend && npm run typecheck && npm test && npm run build`
- `cd frontend && npm run typecheck && npm run build`
- `cd gate-app && npm run typecheck && npm run build`
- Strict UTF-8 check across `backend/src`, `frontend/src`, `gate-app/src`, `docs`, and `README.md`.

Expected: Every command exits `0`, all backend tests green (`0` failures), `0` UTF-8 issues.

- [ ] **Step 3: Commit**

```bash
git add README.md docs/superpowers/specs/2026-12-31-standalone-gate-app-design.md docs/superpowers/plans/2026-12-31-standalone-gate-app.md
git commit -m "docs: document standalone gate-app architecture and plan"
```
