# Design Doc: Sistem Manajemen Akses Bertingkat, Kode Akses Scanner Hari-H, dan Monitor Pembayaran

**Status:** Approved (31 Desember 2026)  
**Tanggal:** 31 Desember 2026  
**Scope:** Backend (`Express` + `Prisma` + `PostgreSQL 16`), Frontend (`Next.js 15 App Router`), dan migrasi aman untuk database produksi aktif (`Neon`).

---

## 1. Latar Belakang & Tujuan (Intent & Why)

Saat ini TixFlow hanya memiliki dua peran (`PARTICIPANT` dan `PANITIA`) di mana setiap `PANITIA` dapat membuat event sendiri dan kepemilikan event diikat ke `Event.createdBy`. Model ini belum mencerminkan alur operasional ticketing di dunia nyata:

1. **Kontrol Katalog dari Atas (Developer / Super Admin):** Ketika penyelenggara (EO) mengajukan event baru, Developer-lah yang memverifikasi dan menginput event ke sistem, lalu membuatkan 1 akun khusus **Admin Event** untuk pengelola event tersebut agar katalog tetap terkendali, tetapi pengelola event tetap mandiri mengelola event-nya sendiri.
2. **Operasional Hari-H Tanpa Friksi (Petugas Scan Sementara):** Pada hari-H, jumlah petugas gerbang bisa belasan hingga puluhan orang yang sering berganti shift dan memakai ponsel pribadi. Membuatkan akun permanen satu per satu terlalu lambat dan berisiko keamanan jangka panjang. Diperlukan **kode akses sementara (*time-limited*)** yang otomatis hangus setelah event selesai.
3. **Transparansi Aliran Dana & Audit (Monitor Pembayaran):** Super Admin memerlukan visibilitas penuh terhadap riwayat transaksi dan aliran dana tiap event (kanal pembayaran seperti GoPay/BCA VA/QRIS, jejak transaksi Midtrans, status lunas/kedaluwarsa/rekonsiliasi, serta pemisahan **Hak EO** vs **Biaya Layanan Platform**).

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
- Menambahkan peran **`SUPER_ADMIN` (Developer)** dengan kendali penuh atas pembuatan event, pengelolaan akun Admin Event (reset password, cabut sesi, nonaktifkan akun), kode akses scanner lintas event, dan audit pembayaran seluruh event.
- Memisahkan pencatat pembuat event (`createdBy`) dari akun pengelola event (`managedBy`) sehingga 1 form pembuatan event oleh Super Admin dapat langsung membuatkan 1 akun `PANITIA` khusus untuk event tersebut (isolasi penuh per event).
- Menghadirkan sistem **Kode Akses Scanner Sementara** (kode acak panjang di-hash SHA-256, rate limit ketat, batas `maxDevices`, tombol Cabut & Buat Baru, rentang `startsAt`–`expiresAt` eksplisit yang divalidasi di **setiap request scan**) dengan **sesi per perangkat** (`scanner_sessions`) menggunakan input **Kode + Nama Petugas saja** (tanpa input Gate).
- Menyediakan **Monitor Pembayaran & Rekonsiliasi** di console admin untuk melacak riwayat transaksi per event, metode bayar (GoPay, QRIS, VA BCA/Mandiri/BNI, OVO, Gratis), ID transaksi Midtrans, flag `reconciliationNote`, serta breakdown **Hak EO (`amount`) vs Biaya Layanan Platform (`adminFee`)**.
- Membangun halaman publik **`/gate`** khusus petugas scan yang **mobile-first**, terisolasi ke 1 event, dan tidak menimpa sesi login akun penonton jika petugas juga punya akun di HP yang sama.

### Non-Goals
- **Perbaikan bug visual mobile halaman lama (`/`, `/events/[id]`, dll.)** ditunda sesuai daftar di [docs/mobile.md](../../mobile.md) dan akan dikerjakan pada iterasi terpisah setelah fitur ini selesai. *(Namun seluruh halaman/komponen baru — khususnya `/gate` dan panel tab baru — langsung dirancang responsif & nyaman di mobile.)*
- **Transfer dana / payout otomatis ke rekening bank EO** tidak dibangun di tahap ini; Monitor Pembayaran bersifat read-only ledger & rekonsiliasi dari data `orders` + Midtrans yang tercatat.
- **Self-registration / pengajuan event online oleh EO** belum dibangun; pengajuan tetap di luar sistem dan input dilakukan oleh Super Admin.

### Anti-Goals (Kegagalan yang Harus Dicegah)
- Kode akses scanner tersimpan plaintext di DB atau masih bisa men-scan tiket setelah `expiresAt` / setelah dicabut.
- Satu kode akses yang dicabut satu perangkatnya malah memaksa 15 petugas lain ikut ter-logout.
- Admin Event (`PANITIA`) bisa mengintip/mengubah event, kode scanner, atau transaksi milik Admin Event lain.
- Migrasi merusak atau menghapus data transaksi & 33 konser live yang sudah ada di Neon PostgreSQL.

---

## 3. Pendekatan Arsitektur (Approaches)

Tiga pendekatan dipertimbangkan sebelum penulisan spesifikasi ini:

| Pendekatan | Ringkasan | Trade-off | Keputusan |
| :--- | :--- | :--- | :--- |
| **Opsi A — Console Admin Adaptif + Cookie & Halaman `/gate` Terpisah** | `/admin/dashboard` dipecah menjadi modul tab adaptif sesuai role (`SUPER_ADMIN` vs `PANITIA`). Petugas hari-H menggunakan tabel `scanner_access_codes` + `scanner_sessions` dengan HttpOnly cookie terpisah `tixflow_scanner_token` dan halaman khusus `/gate`. | Perlu memodularisasi `/admin/dashboard/page.tsx` (1.784 baris) ke komponen `src/components/admin/*`, namun nol duplikasi UI, konsisten dengan Bento Monetra, dan isolasi sesi scanner bersih. | **DIPILIH** (disetujui user) |
| **Opsi B — Portal Terpisah Total (`/super-admin/*`, `/admin/*`, `/gate`)** | Memisahkan rute frontend sepenuhnya untuk Super Admin dan Admin Event. | Banyak duplikasi komponen (daftar event, tier, scanner manager, tabel transaksi) di 2 rute dan lebih berat dirawat. | Ditolak |
| **Opsi C — Petugas Scan Memakai Baris `User` Sementara di Tabel `users`** | Redeem kode membuat akun `GATE_STAFF` sementara memakai cookie `tixflow_token`. | Mengotori tabel `users` dengan ratusan akun sekali pakai, menyulitkan enforcement `startsAt`–`expiresAt`, dan menimpa sesi login penonton di HP petugas. | Ditolak |

---

## 4. Desain Database & Migrasi Aman

### 4.1 Perubahan Prisma Schema (`backend/prisma/schema.prisma`)

1. **Enum `Role`:**
   ```prisma
   enum Role {
     PARTICIPANT
     PANITIA
     SUPER_ADMIN
   }
   ```
2. **Model `User`:**
   - Tambah `isActive Boolean @default(true) @map("is_active")`.
   - Tambah relasi balik:
     - `managedEvents Event[] @relation("ManagedEvents")`
     - `createdScannerCodes ScannerAccessCode[]`
   - Relasi `events Event[]` diberi nama eksplisit `@relation("CreatedEvents")` untuk membedakan pembuat vs pengelola.
3. **Model `Event`:**
   - Tambah `managedBy String? @map("managed_by") @db.Uuid`.
   - Relasi `creator User @relation("CreatedEvents", fields: [createdBy], references: [id])`.
   - Relasi `manager User? @relation("ManagedEvents", fields: [managedBy], references: [id])`.
   - Relasi `scannerAccessCodes ScannerAccessCode[]` dan `scannerSessions ScannerSession[]`.
   - Index `@@index([managedBy])`.
4. **Model Baru `ScannerAccessCode` (`@@map("scanner_access_codes")`):**
   - `id String @id @default(uuid()) @db.Uuid`
   - `eventId String @map("event_id") @db.Uuid` (`onDelete: Cascade`)
   - `createdBy String @map("created_by") @db.Uuid`
   - `codeHash String @unique @map("code_hash") @db.VarChar(64)` — hex SHA-256 dari kode ternormalisasi
   - `codeHint String @map("code_hint") @db.VarChar(24)` — contoh `TXF-••••-9P4Q` untuk tampilan daftar
   - `label String? @db.VarChar(100)` — label opsional (mis. `"Shift Pagi"`)
   - `startsAt DateTime @map("starts_at")`
   - `expiresAt DateTime @map("expires_at")`
   - `maxDevices Int @default(20) @map("max_devices")`
   - `revokedAt DateTime? @map("revoked_at")`
   - `createdAt DateTime @default(now()) @map("created_at")`
   - `@@index([eventId, revokedAt, expiresAt])`
5. **Model Baru `ScannerSession` (`@@map("scanner_sessions")`):**
   - `id String @id @default(uuid()) @db.Uuid`
   - `accessCodeId String @map("access_code_id") @db.Uuid` (`onDelete: Cascade`)
   - `eventId String @map("event_id") @db.Uuid` (`onDelete: Cascade`)
   - `staffName String @map("staff_name") @db.VarChar(80)` — **hanya nama petugas** (tanpa input gate)
   - `tokenHash String @unique @map("token_hash") @db.VarChar(64)` — hex SHA-256 dari token cookie 32-byte acak
   - `revokedAt DateTime? @map("revoked_at")`
   - `lastUsedAt DateTime? @map("last_used_at")`
   - `createdAt DateTime @default(now()) @map("created_at")`
   - `@@index([accessCodeId, revokedAt])`
   - `@@index([eventId, revokedAt])`
6. **Model `Ticket`:**
   - Tambah `checkedInByName String? @map("checked_in_by_name") @db.VarChar(80)`
   - Tambah `scannerSessionId String? @map("scanner_session_id") @db.Uuid` dengan relasi opsional `scannerSession ScannerSession? @relation(fields: [scannerSessionId], references: [id], onDelete: SetNull)`
   - Index `@@index([scannerSessionId])`.

### 4.2 Strategi Migrasi Produksi Aman (Zero Data Loss di Neon)

Karena Neon produksi sudah memiliki 33 konser dan transaksi aktif, migrasi SQL (`20261231000000_tiered_access_scanner_payments/migration.sql`) bersifat **100% additive**:
- `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';` (tidak mereferensikan literal `'SUPER_ADMIN'` di DML dalam file migrasi yang sama agar aman di dalam transaksi PostgreSQL).
- `ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;`
- Perbarui fungsi trigger `invalidate_user_sessions()` agar **ikut menaikkan `session_version`** saat `NEW.is_active IS DISTINCT FROM OLD.is_active` (selain `role` dan `password_hash`).
- `ALTER TABLE events ADD COLUMN managed_by UUID REFERENCES users(id);` diikuti backfill aman:
  `UPDATE events SET managed_by = created_by WHERE managed_by IS NULL;`
  sehingga akun `panitia@tixflow.test` yang ada tidak kehilangan akses ke 33 event demo.
- Buat tabel `scanner_access_codes` (dengan `CHECK (max_devices >= 1 AND max_devices <= 200)` dan `CHECK (expires_at > starts_at)`), tabel `scanner_sessions`, serta kolom audit di `tickets`.

### 4.3 Provisioning Akun Super Admin
- **Demo Seed (`backend/prisma/seed.ts`, hanya DB demo kosong):** Menambahkan akun `developer@tixflow.test` / `Developer123!` (`SUPER_ADMIN`), menetapkan `createdBy = developer.id` dan `managedBy = panitia.id` pada 33 konser demo.
- **Script Provisioning Produksi (`backend/scripts/provision-super-admin.ts` → `npm run admin:provision`):** Membaca `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` (min 12 karakter di produksi), dan `SUPER_ADMIN_NAME` dari environment variable (tanpa kredensial literal di kode), melakukan `upsert` akun `SUPER_ADMIN` secara aman bahkan pada database yang sudah memiliki order (seperti Neon live).

---

## 5. Matriks Hak Akses (RBAC) & Keamanan Autentikasi

| Kemampuan | `SUPER_ADMIN` | `PANITIA` (Admin Event) | `PARTICIPANT` | `SCANNER_SESSION` (`/gate`) |
| :--- | :---: | :---: | :---: | :---: |
| Katalog publik & detail konser | Ya | Ya | Ya | Ya (publik) |
| Beli tiket & lihat `/my-tickets` | Tidak | Tidak | Ya | Tidak |
| Lihat daftar event kelolaan (`/api/events/managed`) | **Semua event** | Hanya `managedBy === user.id` | Tidak | Tidak |
| Buat event baru + buat/assign Admin Event (`POST /api/events`) | **Ya** | **Tidak (`403`)** | Tidak | Tidak |
| Tambah tier tiket (`POST /api/events/:id/tiers`) | **Semua event** | Hanya event miliknya | Tidak | Tidak |
| Kelola akun Admin Event (list, reset password, cabut sesi, suspend) | **Ya** | Tidak | Tidak | Tidak |
| Monitor Pembayaran & Rekonsiliasi (`/api/admin/payments*`) | **Semua event + lengkap (`amount`, `adminFee`, `totalAmount`)** | **Hanya event miliknya** *(khusus `amount` / Hak EO, metode bayar & status; tanpa `adminFee` maupun `totalAmount`)* | Tidak | Tidak |
| Ganti pengelola event (`PATCH /api/events/:id/manager`) | **Ya** | Tidak | Tidak | Tidak |
| Buat / perpanjang / cabut Kode Scanner & cabut per perangkat | **Semua event** | Hanya event miliknya | Tidak | Tidak |
| Validasi QR Check-in (`POST /api/tickets/checkin`) | **Semua event** | Hanya event miliknya | Tidak | **Hanya 1 event pada kode aktif** |

### Pembaruan Middleware Autentikasi
1. **`verifyAuthToken` (`backend/src/utils/jwt.ts`):** Izinkan seluruh nilai enum `Role` (`PARTICIPANT`, `PANITIA`, `SUPER_ADMIN`).
2. **`authenticate` (`backend/src/middlewares/auth.ts`):** Pilih juga `isActive` dari DB; jika `!user.isActive` tolak dengan `401` (`Akun telah dinonaktifkan. Hubungi Developer.`). Pada `login` (`auth.controller.ts`), tolak akun nonaktif dengan `403`.
3. **`tixflow_scanner_token` Cookie:**
   - Cookie terpisah dari `tixflow_token` (`httpOnly: true`, `secure` di produksi, `sameSite: 'lax'`, `path: '/'`, `expires: accessCode.expiresAt`).
   - Divalidasi lewat query DB `scanner_sessions` join `scanner_access_codes` pada **setiap request** `/api/gate/session` dan `POST /api/tickets/checkin`:
     - Token valid & tidak null
     - `session.revokedAt === null`
     - `accessCode.revokedAt === null`
     - `accessCode.startsAt <= now && now <= accessCode.expiresAt`
   - Jika salah satu gagal → tolak `401` dengan pesan spesifik (`Masa berlaku akses scanner telah habis` / `Akses perangkat Anda telah dicabut`) dan hapus cookie `tixflow_scanner_token`.
4. **`authenticateCheckinActor` pada `POST /api/tickets/checkin`:**
   - Mendukung dua sumber identitas tanpa saling bentrok:
     - Jika header `X-TixFlow-Actor: scanner` dikirim dari halaman `/gate` → wajib validasi `tixflow_scanner_token` (meskipun di browser petugas juga ada cookie `tixflow_token` milik `PARTICIPANT`/`PANITIA`).
     - Jika tidak ada header tersebut (dipanggil dari `/admin/scan`) → validasi `tixflow_token` untuk `SUPER_ADMIN` atau `PANITIA`; jika `tixflow_token` tidak ada atau ber-role `PARTICIPANT`, jatuhkan (*fallback*) ke validasi `tixflow_scanner_token`.
   - Kunci transaksi `FOR UPDATE OF e` tetap dipertahankan:
     - `SUPER_ADMIN`: mengunci `e.id` dari tiket tanpa filter `managed_by`.
     - `PANITIA`: filter `e.managed_by = ${userId}::uuid`.
     - `SCANNER`: filter `e.id = ${scannerEventId}::uuid` + perbarui `scanner_sessions.last_used_at = now`.
   - Menulis `checkedInByName` (nama staff scanner atau nama user admin) dan `scannerSessionId` (khusus actor `SCANNER`) secara atomik bersama `status = 'USED'`.

---

## 6. Kontrak REST API Baru & Diperbarui

### 6.1 Pembuatan Event + Akun Admin Event (`POST /api/events` — `SUPER_ADMIN` only)
- Payload menerima data event (`title`, `description`, `eventDate`, `location`) + salah satu blok penugasan pengelola:
  - **Mode Default (`adminAccount`):** `{ name, email, password }` → di dalam **1 transaksi DB atomik**, hash password (`bcrypt` 10 rounds), buat `User` dengan role `PANITIA`, lalu buat `Event` dengan `createdBy = superAdmin.id` dan `managedBy = newAdmin.id`. Email duplikat ditolak `409 Conflict` dan event otomatis di-rollback.
  - **Mode Assign Existing (`managedByUserId`):** UUID akun `PANITIA` yang sudah ada & aktif (`isActive = true`). Jika ID bukan `PANITIA` aktif → `400/404`.
  - Salah satu dari `adminAccount` atau `managedByUserId` wajib diisi (ditolak `400` jika keduanya kosong atau keduanya diisi bersamaan).
- Respons `201 Created` mengembalikan `{ event, assignedAdmin: { id, name, email, role, isActive } }`.

### 6.2 Manajemen Akun Admin Event & Reassign Event (`SUPER_ADMIN` only)
- `GET /api/admin/organizers`: Daftar seluruh akun `Role.PANITIA` beserta `isActive`, `createdAt`, dan ringkasan `managedEvents: [{ id, title, eventDate }]`.
- `POST /api/admin/organizers/:id/reset-password`: Body `{ newPassword }` (min 8 karakter). Hanya boleh menarget akun `Role.PANITIA`. Mengubah `passwordHash` → trigger PostgreSQL otomatis menaikkan `sessionVersion` sehingga seluruh sesi lama EO hangus seketika.
- `POST /api/admin/organizers/:id/revoke-sessions`: Menaikkan `sessionVersion` (+1) untuk akun `Role.PANITIA` target tanpa mengganti password.
- `PATCH /api/admin/organizers/:id/status`: Body `{ isActive: boolean }`. Hanya menarget `Role.PANITIA`. Menonaktifkan akun otomatis menaikkan `sessionVersion` lewat trigger DB sehingga login/JWT EO langsung mati, **sementara kode & sesi petugas scanner yang sedang aktif di hari-H tetap hidup** agar antrean gerbang tidak lumpuh (Super Admin dapat mencabut kode scanner secara terpisah bila diperlukan).
- `PATCH /api/events/:id/manager`: Mengganti `events.managedBy` pada event yang sudah ada — mendukung penugasan ke akun `PANITIA` aktif lain (`managedByUserId`) maupun pembuatan akun `PANITIA` baru secara atomik (`adminAccount`) untuk serah-terima event dari akun yang di-suspend atau membagi 33 event demo yang sudah ada di Neon.

### 6.3 Monitor Pembayaran & Rekonsiliasi (`/api/admin/payments` — `SUPER_ADMIN` & `PANITIA`)
- **Klasifikasi Kanal Bayar (100% Rekonsiliasi):** Setiap transaksi diklasifikasikan secara deterministik:
  - `totalAmount === 0 && status === 'PAID'` → `FREE`
  - else jika `paymentMethod !== null` → nilai enum (`QRIS`, `VA_BCA`, `VA_MANDIRI`, `VA_BNI`, `GOPAY`, `OVO`)
  - else → `OTHER` (mencakup kanal Midtrans Snap lain seperti `credit_card`, `shopeepay`, `cstore`, Permata/BRI/CIMB VA; field mentah `providerPaymentType` tetap ikut ditampilkan per baris). Ini menjamin `SUM(byPaymentMethod)` selalu cocok 100% dengan `totals.paidOrders` dan total nominal.
- `GET /api/admin/payments`:
  - Query params: `eventId?` (UUID), `status?` (`PENDING_PAYMENT|PAID|EXPIRED|CANCELLED`), `paymentMethod?` (`QRIS|VA_BCA|VA_MANDIRI|VA_BNI|GOPAY|OVO|FREE|OTHER`), `needsReconciliation?` (`true|false`), `search?` (mencari di `orderCode`, `user.email`, `user.name`, `providerTransactionId`, `paymentRef`), `page` (default `1`), `limit` (default `20`, maks `100`).
  - Scoping otomatis: jika `req.user.role === 'PANITIA'`, paksa filter `tier.event.managedBy = req.user.userId` (jika `eventId` milik EO lain diminta, kembalikan `403`).
  - Respons: `{ orders: [...], pagination: { page, limit, total, totalPages } }`.
    - Field umum (semua role berhak): `id`, `orderCode`, `status`, `buyer { name, email }`, `event { id, title, managerName }`, `tier { id, name }`, `quantity`, `seatNumber`, `amount` (Hak EO / harga tiket), `channel` (`QRIS|...|FREE|OTHER`), `paymentMethod`, `providerPaymentType`, `paymentRef`, `providerTransactionId`, `providerStatus`, `reconciliationNote`, `createdAt`, `expiresAt`, `paidAt`, `ticketCount`.
    - Field **khusus `SUPER_ADMIN`** (dihilangkan sepenuhnya dari DTO `PANITIA` agar biaya layanan platform tidak bisa dihitung balik): `adminFee`, `totalAmount`.
- `GET /api/admin/payments/summary`:
  - Query param: `eventId?` (UUID).
  - Scoping otomatis sama seperti di atas.
  - Respons:
    - `totals`:
      - Umum: `{ paidOrders, pendingOrders, expiredOrCancelledOrders, needsReconciliationCount, organizerRevenue }`
      - Khusus `SUPER_ADMIN`: tambahan `{ grossRevenue, platformFeeRevenue }`.
    - `byPaymentMethod`: array `{ method, count, amount }` (untuk `SUPER_ADMIN` juga menyertakan `totalAmount` bruto, sehingga `SUM(byPaymentMethod)` selalu 100% cocok dengan `totals`).
    - `byEvent` (khusus `SUPER_ADMIN` saat `eventId` kosong): daftar per-event `{ eventId, title, managerName, paidOrders, grossRevenue, organizerRevenue, platformFeeRevenue, needsReconciliationCount }` diurutkan dari `grossRevenue` tertinggi.

### 6.4 Kode Akses Scanner Sementara & Halaman Gate
- **Manajemen Kode (`SUPER_ADMIN` semua event; `PANITIA` hanya `event.managedBy === user.id`):**
  - `GET /api/events/:id/scanner-codes`: Mengembalikan daftar kode (hanya `codeHint`, tidak pernah plaintext) + status (`ACTIVE` / `SCHEDULED` / `EXPIRED` / `REVOKED`), jumlah perangkat aktif (`activeDeviceCount`), dan daftar `sessions` (`id`, `staffName`, `accessCodeId`, `createdAt`, `lastUsedAt`, `revokedAt`).
  - `POST /api/events/:id/scanner-codes`: Body `{ label?, startsAt?, expiresAt?, maxDevices?, revokePrevious? }`.
    - Default bila `startsAt`/`expiresAt` kosong: `event.eventDate - 3 jam` s/d `event.eventDate + 8 jam`.
    - Validasi: `expiresAt > startsAt`, durasi maks 7 hari (`168` jam — cukup untuk festival multi-hari), `maxDevices` `1..200` (default `20`).
    - Generator kode: `TXF-XXXX-XXXX` memakai `crypto.randomBytes` dan alfabet 32 karakter bebas ambigu (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789` — 40-bit entropy).
    - Jika `revokePrevious: true`, cabut semua kode & sesi aktif sebelumnya untuk event ini dalam 1 transaksi yang sama sebelum membuat kode baru.
    - Respons `201`: `{ accessCode, plainCode }` — **`plainCode` hanya ditampilkan 1 kali pada respons ini**.
  - `PATCH /api/events/:id/scanner-codes/:codeId`: Perpanjang/ubah `startsAt`, `expiresAt`, `maxDevices`, atau `label` (ditolak `409` jika kode sudah `revokedAt !== null`).
  - `POST /api/events/:id/scanner-codes/:codeId/revoke`: Mencabut kode (`revokedAt = now`) beserta seluruh `scanner_sessions` aktif miliknya dalam 1 transaksi atomik.
  - `POST /api/events/:id/scanner-sessions/:sessionId/revoke`: Mencabut **1 perangkat petugas spesifik** (`revokedAt = now`) tanpa memengaruhi perangkat petugas lain.
- **Endpoint Publik Petugas Gate (`/api/gate/*`) & Strategi Rate Limit Venue Wi-Fi:**
  - `POST /api/gate/redeem` — dilindungi `gateRedeemRateLimiter` (**10 percobaan gagal / 15 menit per IP**, `skipSuccessfulRequests: true`), sehingga 20–200 petugas sah yang berbagi 1 IP Wi-Fi venue/CGNAT tidak terkena `429`, sementara serangan brute-force kode salah tetap diblokir setelah 10 kali gagal.
  - `POST /api/tickets/checkin` — dipasang **terpisah dari `globalRateLimiter` berbasis IP (`300 req / 15 min`)** di `app.ts` (tetap lewat `productionOrigin` dan `authenticateCheckinActor`), lalu dilindungi `checkinActorRateLimiter` (**600 request / 15 menit per aktor**, di-key berdasarkan `scanner:<sessionId>` atau `user:<userId>`), agar 20+ petugas di Wi-Fi venue yang sama tidak pernah terkunci `429` di tengah antrean check-in.
    - Body: `{ code: string, staffName: string }` (`staffName` 2–80 karakter; tanpa input Gate).
    - Normalisasi kode: uppercase, hapus spasi/strip (`TXF8K2M9P4Q` atau `TXF-8K2M-9P4Q` sama-sama cocok) → hitung `SHA-256`.
    - Dalam transaksi `SELECT ... FROM scanner_access_codes WHERE code_hash = ... FOR UPDATE`:
      1. Tidak ditemukan atau `revoked_at IS NOT NULL` → `401` (`Kode akses tidak valid atau sudah dicabut.`).
      2. `now < starts_at` → `403` (`Kode akses belum aktif. Aktif mulai ...`).
      3. `now > expires_at` → `403` (`Masa berlaku kode akses telah berakhir.`).
      4. `COUNT(active sessions) >= max_devices` → `409` (`Batas maksimal perangkat untuk kode ini telah tercapai.`).
      5. Buat token 32-byte acak (`crypto.randomBytes(32).toString('hex')`), simpan `SHA-256(token)` di `scanner_sessions`, pasang HttpOnly cookie `tixflow_scanner_token`.
  - `GET /api/gate/session`: Memvalidasi cookie `tixflow_scanner_token` terhadap DB & waktu aktif; mengembalikan info sesi + detail ringkas event.
  - `POST /api/gate/logout`: Mencabut sesi di DB (`revokedAt = now`) dan menghapus cookie `tixflow_scanner_token`.

---

## 7. Desain UI Frontend (Modular Opsi A — Warm Obsidian & Cream)

Seluruh komponen baru wajib memakai 32 semantic CSS tokens (`--bg-canvas`, `--bg-surface`, `--accent-primary`, `--accent-brand`, dll.) tanpa hardcoded hex baru, dengan quiet zone QR tetap `bg-white`.

1. **Modularisasi `/admin/dashboard` (`frontend/src/components/admin/`):**
   - Header / Rail adaptif sesuai `user.role`:
     - **`SUPER_ADMIN` (badge `DEVELOPER`):** 4 tab utama — **Event & Katalog**, **Akun Admin Event**, **Monitor Pembayaran**, **Kode Scanner**.
     - **`PANITIA` (badge `ADMIN EVENT`):** 3 tab — **Event Saya**, **Transaksi Event**, **Kode Scanner**.
   - **`CreateEventWithAdminModal.tsx` (`SUPER_ADMIN` only):** 1 modal glossy Bento untuk membuat event baru + bagian *"Akun Admin Event"* (default: buat akun baru `Nama EO`, `Email`, `Password` dengan tombol *Generate Password*; opsional toggle *"Pilih Akun EO yang Sudah Ada"*).
   - **`OrganizerAccountsPanel.tsx` (`SUPER_ADMIN` only):** Kartu/tabel daftar akun `PANITIA`, badge status `AKTIF`/`NONAKTIF`, daftar event yang dikelola, dan 3 aksi cepat: **Reset Password**, **Cabut Sesi**, **Nonaktifkan/Aktifkan**.
   - **`PaymentMonitorPanel.tsx`:**
     - Baris KPI Bento: **Total Bruto**, **Hak Penyelenggara (EO)**, **Biaya Layanan Platform** *(khusus Super Admin)*, **Transaksi Lunas / Perlu Rekonsiliasi**.
     - Breakdown distribusi kanal bayar (pill/bar **GoPay**, **QRIS**, **BCA VA**, **Mandiri VA**, **BNI VA**, **OVO**, **Gratis**).
     - Filter bar: dropdown **Pilih Event** *(Super Admin)*, **Status**, **Metode Bayar**, toggle **Perlu Rekonsiliasi**, dan kolom pencarian `orderCode / email / ID Midtrans`.
     - Tabel/kartu responsif riwayat transaksi dengan detail alur lengkap (`orderCode`, pembeli, kanal bayar + `providerTransactionId` & `paymentRef`, breakdown dana, timestamp, dan badge status).
   - **`ScannerCodesPanel.tsx`:**
     - Pilih event, atur rentang **`Mulai Aktif` – `Berakhir`** (otomatis terisi H-3 jam s/d H+8 jam dari jadwal event) & **`Maks Perangkat`** (default 20), tombol **Buat Kode Baru** atau **Cabut & Buat Kode Baru**.
     - Banner sorotan sekali-tampil berisi kode acak `TXF-XXXX-XXXX` + tombol **Salin Kode** + tombol **Salin Link `/gate`**.
     - Daftar **Perangkat Petugas Aktif** (`Nama Petugas`, waktu masuk, terakhir scan) dengan tombol **Cabut** per perangkat.
2. **Halaman Baru `/gate` (`frontend/src/app/gate/page.tsx` — Mobile-First):**
   - **State Belum Masuk:** Kartu Bento terpusat dengan input `Kode Akses` (`TXF-XXXX-XXXX`) + `Nama Petugas` + tombol Indigo **Masuk ke Gerbang Scan**.
   - **State Sesi Aktif:** Header ringkas menampilkan nama event, badge nama petugas, sisa waktu aktif (`Aktif s/d ...`), tombol **Keluar**, dan panel kamera `QrScannerPanel` (memanggil `POST /api/tickets/checkin` dengan header `X-TixFlow-Actor: scanner`) + kartu hasil validasi besar kontras tinggi (hijau sukses / merah ditolak) + riwayat scan sesi ini.
3. **Pembaruan Minor Navigasi:**
   - `Navbar.tsx`, `RoleGuardNotice`, `/admin/scan`, dan `/login` mengenali `SUPER_ADMIN` bersama `PANITIA` (redirect login `SUPER_ADMIN` langsung ke `/admin/dashboard`).
   - Halaman `/login` menampilkan tautan ringkas di bawah form: *"Petugas Scan Hari-H? Masuk pakai Kode Akses →"* ke `/gate`.

---

## 8. Keputusan Builder & Hal yang Ditinggalkan untuk Implementasi

### Keputusan yang Sudah Dikonfirmasi User & Keputusan Teknis Builder
1. **Visibilitas Monitor Pembayaran (`Dikonfirmasi User`):** `PANITIA` dapat melihat riwayat transaksi & metode bayar khusus **event miliknya sendiri** dengan nominal **Hak EO (`amount` / `organizerRevenue`) saja** — field `adminFee`, `totalAmount`, `platformFeeRevenue`, dan `grossRevenue` dihilangkan sepenuhnya dari respons `PANITIA` agar biaya layanan platform tidak dapat dihitung balik. `SUPER_ADMIN` melihat semua event dan seluruh breakdown dana lengkap.
2. **Suspensi Akun EO vs Scanner Hari-H (`Dikonfirmasi User`):** Menonaktifkan akun Admin Event (`isActive = false`) menolak login (`403`) dan otomatis memutus sesi JWT EO (`sessionVersion++`) tanpa menghapus event/transaksi, sementara **kode & sesi petugas scanner aktif tetap hidup** agar gerbang hari-H tidak lumpuh (Super Admin tetap bisa mencabut kode scanner secara terpisah).
3. **Rate Limiting Ramah Wi-Fi Venue (`Keputusan Teknis Builder`):** `POST /api/gate/redeem` memakai `skipSuccessfulRequests: true` (10 gagal/15 menit/IP), dan `POST /api/tickets/checkin` dipindah dari limiter berbasis IP ke limiter **per-aktor (`scannerSessionId` / `userId`, 600 req/15 menit)** supaya puluhan petugas di 1 Wi-Fi venue tidak terkena `429`.
4. **Klasifikasi Kanal `OTHER` Midtrans (`Keputusan Teknis Builder`):** Transaksi Midtrans Snap di luar 6 enum awal (mis. kartu kredit, ShopeePay, Permata/BRI VA) dikelompokkan ke `OTHER` (dengan `providerPaymentType` mentah tetap tampil) agar total `byPaymentMethod` selalu 100% cocok dengan total omzet.
5. **Endpoint Reassign Pengelola Event (`Keputusan Teknis Builder`):** Menyertakan `PATCH /api/events/:id/manager` (`SUPER_ADMIN` only) + aksi cepat di UI agar Super Admin bisa menyerahkan event dari EO yang di-suspend ke EO pengganti maupun membagi 33 event demo yang ada.
6. **Batas Durasi Kode Scanner (`Keputusan Teknis Builder`):** Maksimal 7 hari per kode (mendukung festival multi-hari) dan dapat diperpanjang atau dibuat ulang lewat dashboard.

### Diserahkan ke Implementer / Rencana Kerja
- Penamaan helper/file utilitas internal (mis. `scannerAuth.ts`, `scannerCode.ts`), struktur detail komponen sub-tabel, dan penambahan skenario unit/route test di Vitest + pengujian integrasi PostgreSQL.
- Pembaruan dokumentasi OpenAPI (`backend/src/docs/swagger.ts`) dan `README.md` setelah implementasi selesai.
