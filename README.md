> **Sistem Akses Bertingkat, Web Gate Scanner Mandiri (`gate-app/`) & Monitor Pembayaran:** TixFlow mendukung 3 peran (`SUPER_ADMIN` / Developer, `PANITIA` / Admin Event per event lewat `events.managed_by`, dan `PARTICIPANT`), **aplikasi web kerja terpisah untuk petugas scan Hari-H (`gate-app/`)** pada domain Vercel tersendiri (kode acak `TXF-XXXX-XXXX` disimpan hash SHA-256 + sesi per perangkat + masa aktif `startsAt–expiresAt` divalidasi di setiap scan + isolasi origin `GATE_ORIGIN` khusus `/api/gate/*` & `/api/tickets/checkin`), serta **Monitor Pembayaran & Rekonsiliasi** (`/api/admin/payments*`). Lihat [rancangan sistem bertingkat](docs/superpowers/specs/2026-12-31-tiered-access-scanner-payments-design.md) dan [rancangan web gate mandiri](docs/superpowers/specs/2026-12-31-standalone-gate-app-design.md).

> **Live Production (100% Free Stack — No Credit Card):**
> - **Web Utama (Penonton & Admin — Vercel):** https://tixflow-ochre.vercel.app
> - **Web Gate Scanner (Khusus Petugas Hari-H — Vercel `gate-app/`):** Project Vercel terpisah (`tixflow-gate`, proxy same-origin `/api/*` → backend)
> - **Backend API Health:** https://tixflow-backend-two.vercel.app/api/health
> - **Swagger API Docs:** https://tixflow-backend-two.vercel.app/api/docs
> - **Stack:** **Vercel** (Next.js 15 Web Utama + Next.js 15 Web Gate Scanner Mandiri + Serverless Express Backend `sin1`) + **Neon PostgreSQL 16** (`ap-southeast-1`) + **Midtrans Snap Sandbox** (`simulator.sandbox.midtrans.com`).

> **Midtrans Snap Sandbox & Cloud Deploy Live:** Checkout terintegrasi dengan **Midtrans Snap Sandbox** (`POST /api/orders/:id/snap-token`, fallback `POST /api/orders/:id/sync`, dan webhook server-to-server `POST /api/webhooks/midtrans` dengan verifikasi SHA-512 `timingSafeEqual` mendukung `MIDTRANS_SIGNATURE_SECRET_KEY` Multi-Key + konfirmasi authoritative Status API + validasi `gross_amount` `.00` + transaksi atomik idempoten tunggal). Tier gratis (`Rp 0`) diterbitkan atomik dengan batas maksimal **2 tiket gratis/akun/event** & rate limit, sedangkan tier berbayar wajib minimal `Rp 1.000`. Lihat [rancangan lengkap](docs/superpowers/specs/2026-12-30-midtrans-snap-deploy-design.md).

> **Tahap 4:** Akses panitia dibatasi per pemilik event (`Event.createdBy`) pada `/api/events/managed`, penambahan tier, dan check-in QR. Konfigurasi produksi diwajibkan lolos validasi ketat (`envSchema.ts`, proteksi `Origin`, `COOKIE_SECURE=true`, dan pemisahan `docker-compose.yml` vs `docker-compose.dev.yml`). Lihat [detail kontrol akses dan guardrail produksi](docs/SECURITY-STAGE4.md).

> **Tahap 3:** Pembuatan order sekarang memerlukan `Idempotency-Key`; frontend sudah mengirimkannya. Migrasi baru menambahkan relasi `tickets.order_id` dan key unik per pengguna. Lihat [perubahan kontrak API, migrasi, dan hasil pengujian](docs/SECURITY-STAGE3.md).

> **Tahap 2:** Validasi kursi dan pencabutan sesi memerlukan migrasi database baru. Token lama perlu login ulang; logout mencabut sesi aktif lintas perangkat. Lihat [panduan deployment dan pengujian](docs/SECURITY-STAGE2.md).

> **Batas pembayaran simulasi dan seed:** `POST /api/orders/:id/pay` ditolak secara default dan selalu ditolak pada `NODE_ENV=production` (produksi menggunakan alur **Midtrans Snap**). Simulasi lokal tanpa Midtrans hanya dapat diaktifkan dengan `PAYMENT_SIMULATION=true` pada backend nonproduksi. Endpoint `/api/tickets/book` telah dipensiunkan (HTTP 410); gunakan lifecycle order. Startup container hanya menjalankan migrasi dan server, tanpa seed. Seed manual membutuhkan `ALLOW_DEMO_SEED=true`, lingkungan nonproduksi, dan database demo tanpa order.

# TixFlow — World Tour & Local Concert Ticketing, Payment Gateway & Tiered QR Access System

Sistem *ticketing* konser **World Tour, Festival & Lokal Indonesia** berbasis arsitektur *full-stack* (**Next.js 15 + Express + Prisma + PostgreSQL 16**) dengan **denah stadion interaktif (pilih kursi satuan)**, **integrasi Midtrans Snap Sandbox + webhook atomik**, **manajemen akses bertingkat 3 peran (`SUPER_ADMIN`, `PANITIA`, `PARTICIPANT`) + petugas scan sementara Hari-H (`/gate`)**, **Monitor Pembayaran & Rekonsiliasi**, serta **pencegahan overselling/double-booking konkuren (`FOR UPDATE`)**.

---

## Fitur Utama

- **Katalog Konser World Tour, Festival & Lokal Indonesia (`/`):**
  - **33 event** mencakup **16 provinsi** Indonesia:
    - **10 konser World Tour** (`429` kursi demo ter-booking): *BTS @ GBK*, *Coldplay @ GBK*, *BLACKPINK @ GBK*, *My Chemical Romance (MCR) @ JIS*, *Linkin Park @ JIS*, *Bruno Mars @ JIS*, *Avenged Sevenfold (A7X) @ Stadion Madya GBK*, *Green Day @ Stadion Madya GBK*, *Oasis Reunion World Tour @ ICE BSD*, dan *John Mayer @ ICE BSD*.
    - **10 Festival Multi-Artis** lengkap dengan **Lineup Guest Star berfoto asli** (`6–8` penyanyi/band per festival dalam strip avatar bulat Cast-style dengan hover-highlight): *Sampoerna Fest*, *Pestapora*, *Synchronize Fest*, *We The Fest*, *Soundrenaline*, *Prambanan Jazz Fest*, *Bandung Soundwave Fest*, *Surabaya Loud Fest*, *Bali Sunset Music Fest*, dan *Jogja Indie Showcase*.
    - **13 konser Tiket Lokal Indonesia** lintas provinsi (*Tulus*, *Padi Reborn*, *Iwan Fals*, *Denny Caknan & Happy Asmara*, *Sheila on 7*, *Dewa 19*, *Noah*, *Slank*, *Raisa*, *Afgan*, *JKT48*, *Kahitna*, dan *Gigi*).
  - **Interactive LED Pixel Matrix Mosaic Hero (`HeroMosaicWallpaper.tsx`):** Mozaik **30 foto konser asli** dalam *seamless repeating plane* `3×2` (`3240×2160px`) yang bergerak lambat diagonal **135° ke kiri atas** (`65s linear infinite`), dilapisi tekstur **LED Pixel Matrix `5px × 5px`** + soft blur + *Gaussian feather* menyatu ke warna tema (`#F3EEE8` / `#121110`), **spotlight saturasi interaktif 60fps** (`30% → 65%` saat kursor lewat), serta padding bawah aman (`pb-20 sm:pb-24`) agar strip info tidak tertutup mist lip curtain.
  - **Sticky Hero + Feathered Blur Curtain & Scroll Reveal:** Hero diam menempel (`sticky top-16`) sambil meredup & blur halus (`scale`, `opacity`, `blur`), lalu grid **5 kartu per baris** (*borderless* hover-highlight) naik menutupinya lewat kabut blur progresif (*feathered blur mist*). Setiap kartu dilengkapi **Scroll Reveal (`ScrollReveal.tsx`)** & **Shimmer Skeleton Screen (`.tix-skeleton`, `ConcertCardSkeleton`)** agar scroll cepat tetap mulus tanpa ruang kosong.
  - **Single-Row 3-Zone Header (`Navbar.tsx` + React Portal):** Kiri jam/sinyal/brand (**klik logo `TixFlow` dari halaman atau tab mana pun otomatis balik ke menu awal** via `tixflow:go-home`), tengah floating pill switcher (`ALL` / `WORLD TOUR` / `FESTIVAL` / `TIKET LOKAL`), kanan 4 kontrol ikon filter (`Search`, `Province`, `Month`, `Schedule` dengan **Modal Kalender Glossy Translucent Glass**) + tombol **Sun/Moon** toggle tema + **Avatar Dropdown** soft-glass (label kiri, ikon kanan). Transparan di atas halaman dan solid saat discroll; pencarian mendukung alias band & nama guest star (`mcr`, `hindia`, `mahalini`, `niki`, `barasuara`, `so7`, dll.).
  - **Dual Theme System & Semantic Color Tokens (Tahap 1 & Tahap 2 Selesai — Warm DNA):** `ThemeContext.tsx` + inline `<script>` anti-kedip (*zero flash*) di `layout.tsx` (`data-scroll-behavior="smooth"` + favicon `icon.svg` `#1B1A18` / Indigo `#6366F1` / Acid Lime `#C6F135`) + **32 semantic CSS variables** & **4 helper `color-mix`** (`.tix-header-scrolled`, `.tix-popover-glass`, `.tix-modal-glass`, `.tix-curtain-fade`) di `globals.css` (`scrollbar-gutter: stable`, seluruh *legacy override* `html[data-theme='light'] main [...]` sudah dihapus bersih) yang menyatukan undertone hangat di **100% seluruh halaman & komponen UI** (termasuk `Navbar`, `Footer`, `StateViews`, `StatusBadge`, `HeroMosaicWallpaper`, `/`, `/login`, `/register`, `/checkout/[orderId]`, `/my-tickets`, `/events/[id]`, `/admin/dashboard`, dan `/admin/scan`):
    - **Warm Obsidian Dark (`:root`, default):** `#121110` canvas, `#1B1A18` surface, `#211F1D` elevated, `#262421` subtle tile, `#F3EEE8` ink.
    - **Warm Cream Light (`html[data-theme='light']`):** `#F3EEE8` canvas, `#FFFDF9` surface, `#FAF7F2` elevated, `#EFE9E0` subtle tile, `#1E1D1B` ink, `#242320` soft charcoal.
    - **Aturan Hierarki Aksen Terkunci:** **Indigo (`#4338CA` / `#6366F1`)** untuk CTA utama, harga & link; **Warm Charcoal (`#242320` / `#F3EEE8`)** untuk tab aktif & badge `DIPILIH`; **Acid Lime (`#C6F135`)** khusus badge `TIKET VALID` & aksen micro (bar grafik aktif, ring avatar aktif, progress bar tier); serta 3 pasang status semantik (`emerald`/`amber`/`rose`).
    - **Pengecualian Terkunci:** Quiet zone **QR Code** dan badge **logo resmi bank/e-wallet SVG** tetap putih murni (`#FFFFFF` / `bg-white`), dan warna zona denah stadion SVG (`stadiumLayouts.ts` / `StadiumSeatingMap.tsx`) + gradien `TierPassDeck.tsx` tetap terpisah sebagai konstanta visualisasi domain.
  - **105 foto asli Wikimedia Commons (tanpa gambar AI):** `69` foto konser & festival di `frontend/public/images/concerts/` + `36` foto profil artis/band guest star di `frontend/public/images/artists/`.

- **Detail Konser Bento Terpadu & Denah Stadion Interaktif (World Tour):**
  - **1 Shell Bento Persisten 4 Tab (`Ringkasan` | `Pilih Tiket` | `Galeri Konser` | `Ketentuan`):** Tab navigasi terkunci presisi di tengah (`sm:grid-cols-3`, tanpa lompat posisi), **Concert Spotlight Card** dengan feather mask horizontal sesuai tema, **benefit spesifik per level tier** (*Entry / Mid / VIP*) + label akses Bahasa Indonesia (`getTierAccessLabel`), persentase kuota akurat (`Math.round`), dan panel konten `lg:min-h-[342px]` seimbang.
  - **Ringkasan Pesanan + Interactive Card-Deck Shuffle (`TierPassDeck.tsx`):** Tinggi sidebar terkunci rapi di semua tab, menampilkan tumpukan kartu asli kategori tiket dengan animasi **swing-out & tuck-behind** terkontrol saat ganti kategori (bisa diklik langsung dari dek), **stepper `Jumlah Tiket` (`1–4` per transaksi untuk Lokal/Festival)** tanpa duplikasi daftar tier, dan rincian biaya real-time (`Harga × jumlah + Biaya Layanan 2,5%`).
  - **4 layout arsitektural unik** dalam satu gaya desain gelap obsidian (dilindungi `.keep-dark` di Mode Terang):
    1. **`GBK_OVAL` (BTS, Coldplay & BLACKPINK @ GBK):** Full 360° oval tertutup, panggung tengah `STAGE 360°`, VIP `V1–V6`, cincin dalam `Z1–Z8`, cincin luar 12 zona `Z1A–Z12A`.
    2. **`JIS_HORSESHOE` (MCR, Linkin Park & Bruno Mars @ JIS):** Flat-top U-bowl curam dengan sayap trapesium `W1`/`W2` (`RESTRICTED VIEW`), box VIP tengah `VC1`/`VC2` di belakang `FOH`, Festival `FL`/`FR`, serta lengkung Tier 1–3.
    3. **`MADYA_OVAL` (A7X & Green Day @ Stadion Madya GBK):** End-stage oval dengan T-runway & B-Stage (`A1–A6`, `SL`/`SR`, `E1*`, `S2*/E2*/N2*`).
    4. **`SYMPHONY_HALL` (Oasis & John Mayer @ ICE BSD):** Hall simfoni (`F1–F2`, `G1–G3`, `S1–S4`).
  - **Penamaan Kursi Konsisten (World Tour):** Seluruh 10 konser World Tour memakai penamaan kategori bernomor yang selaras dengan denah (`CAT 3 Tribun Atas`, `CAT 2 Tribun Atas`, `CAT 1 Tribun Bawah`, `Tribun Silver`, `VIP ...` — tanpa kontradiksi *standing* vs nomor kursi) serta zona `Lantai Tengah Kiri/Kanan` (`LOWER_BOWL`) pada denah JIS & Stadion Madya.
  - Status kursi real-time dari database: **Tersedia** (warna tier), **Sudah Dibooking** (abu-abu `×`), **Hold Bayar 10 Menit** (amber berikon jam), dan **Dipilih** (putih menyala). Festival & konser lokal memakai kartu kategori simpel dengan stepper jumlah tiket.

- **Checkout & Integrasi Midtrans Snap Sandbox (`/checkout/[orderId]`):**
  - Desain **bento layout dual-theme (Warm Obsidian & Warm Cream)** dengan stepper **`1 Pilih Kursi → 2 Pembayaran → 3 E-Ticket`**, CTA utama **Indigo**, quiet zone QR Code & badge logo resmi bank/e-wallet SVG terkunci putih murni (`#FFFFFF`), serta mendukung **multi-tiket (`quantity: 1–4`)** untuk Lokal/Festival (otomatis menerbitkan `N` kode QR unik saat `PAID`).
  - **Seat & quota hold 10 menit** (`PENDING_PAYMENT`) dengan timer `MM:SS`, expiry token Snap diselaraskan ke sisa hold (`< 20` detik ditolak), dan pelepasan otomatis (*auto-expiry* CTE atomik dengan grace buffer 90 detik untuk order Snap yang sedang diproses).
  - **Integrasi Midtrans Snap Sandbox:** `POST /api/orders/:id/snap-token` (in-flight coalescing & cache reuse), popup `snap.js`, fallback sinkronisasi server-to-server `POST /api/orders/:id/sync`, serta webhook `POST /api/webhooks/midtrans` dengan verifikasi SHA-512 `timingSafeEqual` (mendukung `MIDTRANS_SIGNATURE_SECRET_KEY` Multi-Key) + konfirmasi authoritative Midtrans Status API + transaksi rekonsiliasi atomik idempoten tunggal (`reconcileOrderFromProvider`).
  - **Tier Gratis (`Rp 0`) & Harga Minimum:** Tier gratis memerlukan login, dibatasi maksimal **2 tiket gratis per akun per event**, kena rate limit, dan diterbitkan langsung `PAID` atomik (`FREE-...`); tier berbayar wajib minimal `Rp 1.000`.
  - E-Ticket QR hanya diterbitkan setelah status order menjadi **`PAID`**. Pesanan yang belum dibayar muncul di banner **Menunggu Pembayaran** pada `/my-tickets` untuk dilanjutkan atau dibatalkan.

- **E-Ticket (`/my-tickets`), Konsol Admin Bertingkat (`/admin/dashboard`), Gate Scanner (`/admin/scan`) & Petugas Hari-H (`/gate`):**
  - **E-Ticket (`TicketCard.tsx`):** Dimigrasi penuh ke semantic tokens Warm Obsidian & Warm Cream dengan border/shadow tegas di layar low-contrast, header gelap `#1E1D1B` bertinggi seragam (`line-clamp-1`), **tanpa duplikasi data**, tombol **Salin Kode** inline langsung di sebelah UUID di bawah QR (juga di modal `Perbesar QR`), istilah seragam Bahasa Indonesia (`TUR DUNIA`, `SUDAH MASUK`, `PINDAI DI GERBANG`, `Status Masuk`), serta quiet zone QR Code dikunci `#FFFFFF` dengan `fgColor="#1E1D1B"`.
  - **Konsol Admin Adaptif Modular (`/admin/dashboard` + `frontend/src/components/admin/`):** Mempertahankan **Layout Bento 3-kolom *flush* bergaya Monetra** (`0px` ruang kosong) dengan navigasi tab adaptif sesuai peran:
    - **`SUPER_ADMIN` (Developer — 4 Tab):**
      1. **Event & Katalog:** Lihat seluruh event, buat event baru sekaligus buatkan akun **Admin Event** khusus dalam 1 form atomik (`CreateEventWithAdminModal.tsx`, mendukung *Generate Password* & *Salin Kredensial* 1× tampil) atau tugaskan ke EO aktif lain, tambah tier, serta **Ganti EO** (`ReassignManagerModal.tsx` → `PATCH /api/events/:id/manager`).
      2. **Akun Admin Event (`OrganizerAccountsPanel.tsx`):** Daftar seluruh akun `PANITIA`, status `AKTIF`/`NONAKTIF`, **Reset Password**, **Cabut Sesi** (`sessionVersion++`), **Nonaktifkan/Aktifkan** (memutus sesi login EO tanpa mematikan scanner hari-H yang sedang berjalan), serta tombol cepat **Scanner** per event untuk mencabut kode/sesi scanner bila dibutuhkan.
      3. **Monitor Pembayaran & Rekonsiliasi (`PaymentMonitorPanel.tsx`):** Audit riwayat transaksi lintas seluruh event, breakdown **Total Bruto**, **Hak Penyelenggara (EO)**, **Biaya Layanan Platform**, distribusi kanal (`GoPay`, `QRIS`, `BCA VA`, `Mandiri VA`, `BNI VA`, `OVO`, `Gratis`, `Lainnya/OTHER` 100% rekonsiliasi), tabel aliran dana per event, jejak `providerTransactionId` & `paymentRef` Midtrans, serta filter **Perlu Rekonsiliasi**.
      4. **Kode Scanner (`ScannerCodesPanel.tsx`):** Buat kode acak `TXF-XXXX-XXXX` (disimpan hash SHA-256, plaintext 1× tampil + tombol salin link `/gate`), atur jendela `startsAt`–`expiresAt` (default H-3 jam s/d H+8 jam, maks 7 hari, tombol cepat `+2 Jam`), batas `maxDevices` (1–200), cabut kode (cascade semua sesi), atau cabut **per perangkat petugas**.
    - **`PANITIA` (Admin Event — 3 Tab):** Hanya mengakses event yang ditugaskan padanya (`events.managedBy`): **Event Saya** (statistik kuota & tambah tier, tanpa tombol buat event), **Transaksi Event** (hanya nominal **Hak EO `amount`**, metode bayar & status — `adminFee`, `totalAmount`, `grossRevenue`, dan `platformFeeRevenue` dihilangkan sepenuhnya dari DTO), serta **Kode Scanner** khusus event miliknya.
  - **Web Khusus Petugas Scan Hari-H (`gate-app/`, Mobile-First & PWA Standalone):** Aplikasi web mandiri di domain berbeda (tanpa katalog, navbar, atau tombol login/daftar penonton) — petugas tinggal buka link Web Gate yang dibagikan dari tombol **Salin Link Web Gate** di dashboard, memasukkan **Kode Akses** (`TXF-XXXX-XXXX`, `autoCapitalize="characters"`, `spellCheck={false}`) dan **Nama Petugas** (tanpa input Gate). Memakai proxy same-origin `/api/*` + HttpOnly cookie terpisah (`tixflow_scanner_token`, `maxAge` 7 hari agar perpanjangan `+2 Jam` tetap hidup), dibatasi ketat di backend lewat `GATE_ORIGIN` hanya ke `/api/gate/*` & `/api/tickets/checkin`, mencatat `checkedInByName` + `scannerSessionId`, dilengkapi PWA `manifest.webmanifest`, guard unmount kamera, dan rate limiter ramah Wi-Fi venue (`gateRedeemRateLimiter`, `preAuthCheckinRateLimiter`, `checkinActorRateLimiter`).
  - **Gate Scanner Admin (`/admin/scan`):** Validasi check-in QR gerbang secara atomik (`VALID → USED`) untuk `SUPER_ADMIN` dan `PANITIA` (menampilkan nama petugas/admin validator `checkedInByName`).

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, `framer-motion`, `qrcode.react`, `html5-qrcode`, `lucide-react`
- **Typography:** `Barlow Condensed` (display/headline), `DM Sans` (body), `JetBrains Mono` (clock, harga, kursi, UUID)
- **Backend:** Node.js 22, Express, TypeScript, Zod (validasi input), Swagger UI (`swagger-ui-express`)
- **Database & ORM:** PostgreSQL 16 + Prisma ORM (SQL migrations, `CHECK (remaining_quota >= 0)`, partial unique indexes)
- **Security & Auth:** `bcrypt`, `jsonwebtoken` (HTTP-Only Cookie `tixflow_token` + `sessionVersion` DB revocation), opaque SHA-256 device session cookie `tixflow_scanner_token`, 3-tier RBAC (`PARTICIPANT` / `PANITIA` / `SUPER_ADMIN`), `helmet`, `express-rate-limit` (venue-Wi-Fi-safe per-actor check-in limiter), Midtrans SHA-512 `timingSafeEqual` webhook verification.
- **Payment Gateway:** Midtrans Snap Sandbox (`app.sandbox.midtrans.com` & `api.sandbox.midtrans.com`, Multi-Key `MIDTRANS_SIGNATURE_SECRET_KEY`).
- **Cloud & Infrastructure:** Vercel (Next.js 15 Frontend + Serverless Express Backend `sin1`) + Neon PostgreSQL 16 (`ap-southeast-1`) + Multi-stage Docker & Docker Compose (`docker-compose.yml` produksi & `docker-compose.dev.yml` lokal).

---

## System Architecture

```mermaid
flowchart LR
    Client["Next.js 15 Frontend (Vercel / :3000)"] -->|"Same-origin /api/* rewrite + HttpOnly Cookies"| API["Express API + Zod + 3-Tier RBAC (Vercel sin1 / :4000)"]
    API -->|"Prisma $transaction + SELECT ... FOR UPDATE"| DB[("Neon PostgreSQL 16 (ap-southeast-1)")]
    API <-->|"Snap Token, Core Status API & SHA-512 Webhook"| Midtrans["Midtrans Snap Sandbox"]
    Gate["Hari-H Gate Staff (/gate)"] -->|"tixflow_scanner_token + X-TixFlow-Actor: scanner"| API
    Admin["Developer & Admin Event (/admin/dashboard)"] -->|"Events, Organizers, Payments & Scanner Codes"| API
    API -->|"/api/docs"| Swagger["Swagger UI (OpenAPI 3.0.3)"]
```

---

## Database Schema (ERD — 7 Tables)

```mermaid
erDiagram
    users ||--o{ events : "creates (created_by) & manages (managed_by)"
    users ||--o{ tickets : "owns (user_id)"
    users ||--o{ orders : "places (user_id)"
    users ||--o{ scanner_access_codes : "creates (created_by)"
    events ||--o{ ticket_tiers : "has (event_id)"
    events ||--o{ scanner_access_codes : "issues (event_id)"
    events ||--o{ scanner_sessions : "scopes (event_id)"
    scanner_access_codes ||--o{ scanner_sessions : "spawns (access_code_id)"
    scanner_sessions ||--o{ tickets : "audits check-in (scanner_session_id)"
    ticket_tiers ||--o{ tickets : "issues (tier_id)"
    ticket_tiers ||--o{ orders : "holds (tier_id)"
    orders ||--o{ tickets : "issues (tickets.order_id)"

    users {
        uuid id PK
        string name
        string email UK
        int session_version "auto-incremented by DB trigger"
        boolean is_active "default true"
        string password_hash
        enum role "PARTICIPANT | PANITIA | SUPER_ADMIN"
        datetime created_at
    }

    events {
        uuid id PK
        string title
        text description
        datetime event_date
        string location
        uuid created_by FK
        uuid managed_by FK "nullable, Admin Event owner"
    }

    ticket_tiers {
        uuid id PK
        uuid event_id FK
        string name
        int price "0 (free) or >= 1000"
        int total_quota
        int remaining_quota "CHECK (remaining_quota >= 0)"
    }

    orders {
        uuid id PK
        string order_code UK "TXF-XXXXXXXX"
        uuid user_id FK
        uuid tier_id FK
        string idempotency_key "UNIQUE (user_id, idempotency_key)"
        string seat_number "nullable, partial UK while PENDING_PAYMENT"
        int quantity "default 1 (1-4 non-seated)"
        int amount
        int admin_fee
        int total_amount
        enum payment_method "QRIS | VA_BCA | VA_MANDIRI | VA_BNI | GOPAY | OVO"
        string payment_ref
        string snap_token
        string provider_transaction_id "partial UK"
        string provider_status
        string provider_payment_type
        text reconciliation_note
        enum status "PENDING_PAYMENT | PAID | EXPIRED | CANCELLED"
        datetime expires_at "10-min seat hold"
        datetime paid_at
        uuid ticket_id FK "legacy first ticket UK"
        datetime created_at
    }

    tickets {
        uuid id PK
        string ticket_code UK "UUID v4 QR payload"
        uuid user_id FK
        uuid tier_id FK
        uuid order_id FK "nullable, ON DELETE RESTRICT"
        string seat_number "nullable, partial UK while active"
        enum status "VALID | USED | CANCELLED"
        datetime checked_in_at
        string checked_in_by_name "staff or admin name"
        uuid scanner_session_id FK "nullable"
        datetime created_at
    }

    scanner_access_codes {
        uuid id PK
        uuid event_id FK
        uuid created_by FK
        string code_hash UK "SHA-256 hex of TXF-XXXX-XXXX"
        string code_hint "masked display e.g. TXF-••••-9P4Q"
        string label
        datetime starts_at
        datetime expires_at "CHECK (expires_at > starts_at)"
        int max_devices "CHECK (1..200)"
        datetime revoked_at
        datetime created_at
    }

    scanner_sessions {
        uuid id PK
        uuid access_code_id FK
        uuid event_id FK
        string staff_name "nama petugas hari-H"
        string token_hash UK "SHA-256 hex of cookie token"
        datetime revoked_at
        datetime last_used_at
        datetime created_at
    }
```

### Riwayat Migrasi Prisma (`backend/prisma/migrations/`)
1. `20261125000000_init` — Skema awal + `CHECK (remaining_quota >= 0)`.
2. `20261229000000_add_ticket_seat_number` — Kolom `tickets.seat_number` + partial unique index `tickets_tier_seat_active_unique`.
3. `20261229010000_add_payment_orders` — Tabel `orders`, enum `OrderStatus` & `PaymentMethod`, + partial unique index `orders_tier_seat_pending_unique`.
4. `20261229020000_add_order_quantity` — Kolom `orders.quantity` (default `1`) + penyesuaian hold/auto-expiry CTE `SUM(quantity)` dan penerbitan multi E-Ticket QR saat `PAID`.
5. `20261230000000_session_revocation` — Kolom `users.session_version` + trigger PostgreSQL `users_invalidate_sessions` untuk pencabutan sesi otomatis saat perubahan role/password dan logout lintas perangkat.
6. `20261230010000_order_idempotency_and_tickets` — Kolom `orders.idempotency_key` (`UNIQUE (user_id, idempotency_key)`), relasi 1-ke-banyak `tickets.order_id` (`ON DELETE RESTRICT`), dan backfill aman untuk tiket pertama historis.
7. `20261230020000_add_midtrans_snap_fields` — Kolom `snap_token`, `snap_redirect_url`, `provider_transaction_id` (partial unique index), `provider_status`, `provider_payment_type`, dan `reconciliation_note` pada `orders`.
8. `20261231000000_tiered_access_scanner_payments` — Enum `Role.SUPER_ADMIN`, `users.is_active` (trigger `invalidate_user_sessions` ikut menaikkan `session_version`), `events.managed_by` (backfill dari `created_by`), tabel `scanner_access_codes` & `scanner_sessions`, serta kolom audit `tickets.checked_in_by_name` & `tickets.scanner_session_id`.

---

## Mekanisme Anti-Overselling, Seat-Hold & Atomic Check-in

1. **Unified Lock Order, Idempotency & Partial Unique Index (`POST /api/orders`):**
   - Seluruh operasi tulis inventaris mengikuti urutan lock seragam **`event → tier → order → ticket`** dengan retry terbatas (`transactionWithRetry`) untuk konflik deadlock/serialisasi (`40P01` / `40001` / `P2034`).
   - `POST /api/orders` mewajibkan header `Idempotency-Key` (dilindungi `pg_advisory_xact_lock` + unique index `(user_id, idempotency_key)`) serta validasi kursi berbasis inventaris venue (`seatInventory.ts`).
   - `tickets_tier_seat_active_unique` menjamin satu kursi tidak bisa diterbitkan ke dua tiket aktif (`status <> 'CANCELLED'`), `orders_tier_seat_pending_unique` mencegah hold ganda (`409 Conflict`), dan `CHECK (remaining_quota >= 0)` menjadi jaring pengaman terakhir.

2. **Atomic Auto-Expiry (`releaseExpiredOrders` & `expireLockedTier` di [orderExpiry.ts](backend/src/utils/orderExpiry.ts)):**
   - Memproses tiap tier dalam transaksi terpisah dengan urutan lock `event → tier` lalu CTE tunggal berbasis `clock_timestamp()` (`UPDATE orders ... WHERE status = 'PENDING_PAYMENT' AND expires_at <= clock_timestamp() RETURNING quantity` + `SUM(quantity)`) agar request paralel tidak pernah menaikkan `remaining_quota` dua kali.

3. **Atomic Event-Scoped Check-in (`POST /api/tickets/checkin`):**
   - Mendukung 3 aktor validasi (`SUPER_ADMIN` lintas event, `PANITIA` terikat `events.managed_by`, dan petugas `/gate` terikat `scanner_sessions.event_id` yang divalidasi `startsAt`–`expiresAt` & status revoke di setiap request) dengan limiter ramah Wi-Fi venue (`preAuthCheckinRateLimiter` + `checkinActorRateLimiter` per perangkat/user).
   - Mengunci baris event (`FOR UPDATE OF e`) lalu menjalankan `prisma.ticket.updateMany({ where: { ticketCode, status: 'VALID', ...scope }, data: { status: 'USED', checkedInAt, checkedInByName, scannerSessionId } })`. Satu QR Code hanya lolos scan 1 kali (`200 OK`), scan paralel kedua ditolak (`409 Conflict`), dan tiket milik event lain ditolak `404` tanpa membocorkan status atau data peserta.

---

## REST API Contract

Dokumentasi interaktif Swagger UI tersedia di **`http://localhost:4000/api/docs`** (OpenAPI JSON di `/api/docs.json`).

| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Health check backend |
| `POST` | `/api/auth/register` | Public | Registrasi akun (`PARTICIPANT`) + cookie JWT |
| `POST` | `/api/auth/login` | Public | Login + HTTP-only JWT cookie (`tixflow_token`) |
| `POST` | `/api/auth/logout` | Public | Hapus cookie sesi |
| `GET` | `/api/auth/me` | Authenticated | Profil user aktif |
| `GET` | `/api/events` | Public | Daftar seluruh konser & tier publik (otomatis sweep expired hold) |
| `GET` | `/api/events/managed` | `SUPER_ADMIN` / `PANITIA` | Daftar konser kelolaan (`SUPER_ADMIN`: semua event; `PANITIA`: filter `Event.managedBy` di server) |
| `GET` | `/api/events/:id` | Public | Detail konser & sisa kuota tier |
| `GET` | `/api/events/:id/seats` | Public | Daftar `bookedSeats` dan `heldSeats` real-time |
| `POST` | `/api/events` | `SUPER_ADMIN` only | Buat konser baru sekaligus buat/tugaskan akun Admin Event (`managedBy`) dalam 1 transaksi atomik |
| `PATCH` | `/api/events/:id/manager` | `SUPER_ADMIN` only | Alihkan `managedBy` event ke akun Admin Event aktif lain atau akun baru secara atomik |
| `POST` | `/api/events/:id/tiers` | `SUPER_ADMIN` / `PANITIA` owner | Tambah kategori tiket pada event kelolaan (terkunci setelah reservasi pertama untuk konser duduk, maks 3 tier) |
| `GET/POST` | `/api/admin/organizers*` | `SUPER_ADMIN` only | Kelola akun Admin Event (`GET /`, `POST /:id/reset-password`, `POST /:id/revoke-sessions`, `PATCH /:id/status`) |
| `GET` | `/api/admin/payments*` | `SUPER_ADMIN` / `PANITIA` | Monitor Pembayaran & Rekonsiliasi (`/` & `/summary`; `SUPER_ADMIN` penuh + Platform Fee, `PANITIA` hanya event miliknya & Hak EO saja) |
| `GET/POST/PATCH` | `/api/events/:id/scanner-codes*` | `SUPER_ADMIN` / `PANITIA` owner | Buat/perpanjang/cabut kode akses scanner (`TXF-XXXX-XXXX`, hash SHA-256) & cabut sesi per perangkat (`/:id/scanner-sessions/:sessionId/revoke`) |
| `POST/GET` | `/api/gate/*` | Public / Scanner | Redeem kode + nama petugas (`POST /redeem`), cek sesi (`GET /session`), & keluar (`POST /logout`) dengan cookie `tixflow_scanner_token` |
| `POST` | `/api/orders` | `PARTICIPANT` only | Buat order `PENDING_PAYMENT` + hold kursi/kuota 10 menit (wajib header `Idempotency-Key`, validasi inventaris kursi, atau `quantity` `1–4` Lokal/Festival) |
| `GET` | `/api/orders/my` | `PARTICIPANT` only | Daftar pesanan milik user beserta relasi `tickets[]` |
| `GET` | `/api/orders/:id` | `PARTICIPANT` only | Detail pesanan tunggal |
| `POST` | `/api/orders/:id/snap-token` | `PARTICIPANT` only | Buat / pakai ulang token **Midtrans Snap** dengan expiry selaras sisa hold 10 menit (tolak `< 20` detik) |
| `POST` | `/api/orders/:id/sync` | `PARTICIPANT` only | Sinkronisasi fallback server-to-server ke Midtrans Core Status API lewat mesin settlement atomik yang sama dengan webhook |
| `POST` | `/api/webhooks/midtrans` | Midtrans Server | Webhook notifikasi Midtrans (dipasang sebelum `productionOrigin`, diverifikasi SHA-512 `timingSafeEqual` & `gross_amount`) |
| `POST` | `/api/orders/:id/pay` | `PARTICIPANT` only | Simulasi konfirmasi pembayaran nonproduksi (`PAYMENT_SIMULATION=true`); default & produksi selalu `503` |
| `POST` | `/api/orders/:id/cancel` | `PARTICIPANT` only | Batalkan order pending & lepas kursi/kuota |
| `POST` | `/api/tickets/book` | *Deprecated (`410`)* | Dinonaktifkan permanen (`410 Gone`); seluruh penerbitan tiket wajib melewati `/api/orders` |
| `GET` | `/api/tickets/my` | `PARTICIPANT` only | Daftar E-Ticket milik user beserta `ticketCode`, `orderId`, & `seatNumber` |
| `POST` | `/api/tickets/checkin` | `SUPER_ADMIN` / `PANITIA` owner / Gate Scanner | Validasi QR Code tiket secara atomik + catat `checkedInByName` (limiter per-aktor ramah Wi-Fi venue; `404` untuk tiket event lain tanpa bocor PII) |

---

## Cara Menjalankan

### Via Docker Compose
- **Pengembangan Lokal (`docker-compose.dev.yml`):**
  ```bash
  docker compose -f docker-compose.dev.yml up -d --build
  ```
- **Produksi Hardened (`docker-compose.yml` + `.env.production.example`):**
  Salin [`.env.production.example`](.env.production.example) menjadi `.env` berisi secret unik & origin HTTPS, lalu jalankan:
  ```bash
  docker compose up -d --build
  ```
> **Catatan Setup Lokal (Windows + WSL2):** Pada lingkungan pengembangan ini, Docker berjalan di dalam **WSL2 (`Ubuntu-24.04`)** (`db` pada `:5432` & `backend` pada `:4000`), sementara frontend terbaru dijalankan lewat host `npm run dev` pada `:3000`. Jangan jalankan container `tixflow-frontend` bersamaan dengan `next dev` agar port `3000` tidak bentrok.

### Deploy Cloud Gratis Tanpa Kartu (Vercel + Neon + Midtrans Sandbox)
Konfigurasi aktif produksi memakai 100% layanan gratis tanpa kartu kredit:
1. **Database — Neon (PostgreSQL 16, Region Singapore `ap-southeast-1`):**
   - Ambil **Direct Connection URL** (tanpa `-pooler`, dengan `sslmode=require`) agar `prisma migrate deploy`, `SELECT ... FOR UPDATE`, dan `pg_advisory_xact_lock` berjalan optimal.
   - Jalankan migrasi & seed 1 kali dari lokal saat database masih kosong:
     ```bash
     DATABASE_URL="<neon-direct-url>" npx prisma migrate deploy
     NODE_ENV=development ALLOW_DEMO_SEED=true DATABASE_URL="<neon-direct-url>" npm run prisma:seed
     ```
2. **Backend — Vercel Serverless Express (Hobby, Root Directory: `backend`, Region `sin1`):**
   - Dikonfigurasi lewat `backend/api/index.ts` dan `backend/vercel.json` (`installCommand: "npm ci --include=dev"`, `buildCommand: "npx prisma generate && npm run build"`, `regions: ["sin1"]`, Prisma `binaryTargets = ["native", "rhel-openssl-3.0.x"]`).
   - Env vars utama: `NODE_ENV=production`, `DATABASE_URL` (Neon Direct), `JWT_SECRET` (acak ≥ 32 karakter), `JWT_EXPIRES_IN=7d`, `CORS_ORIGIN=https://<domain-frontend-vercel>`, `GATE_ORIGIN=https://<domain-gate-vercel>` (terisolasi khusus `/api/gate/*` & `/api/tickets/checkin`), `COOKIE_SECURE=true`, `TRUST_PROXY_HOPS=1`, `PAYMENT_PROVIDER=midtrans`, `MIDTRANS_IS_PRODUCTION=false`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY` (wajib untuk akun Midtrans Multi-Key), `PAYMENT_SIMULATION=false`, `ALLOW_DEMO_SEED=false`.
   - Pasang **Payment Notification URL** di Midtrans Sandbox Dashboard (**Settings → Payment → Notification URL**) ke `https://<domain-backend-vercel>/api/webhooks/midtrans`.
   - *(Alternatif: `backend/` juga tetap kompatibel untuk Render Web Service maupun Docker Compose produksi.)*
3. **Frontend Web Utama — Vercel Next.js 15 (Hobby, Root Directory: `frontend`):**
   - Env vars: `NEXT_PUBLIC_API_URL=same-origin`, `BACKEND_API_URL=https://<domain-backend-vercel>`, dan `NEXT_PUBLIC_GATE_APP_URL=https://<domain-gate-vercel>` (Next.js `rewrites` mem-proxy `/api/:path*` same-origin agar cookie `HttpOnly; Secure; SameSite=Lax` & `productionOrigin` berjalan mulus).
   - Font (`Barlow Condensed`, `DM Sans`, `JetBrains Mono`) dimuat lewat Google Fonts stylesheet di `layout.tsx` agar build Vercel kebal dari isu regex `@next/font/google` pada Next.js 15.3.
4. **Web Gate Scanner Mandiri — Vercel Next.js 15 (Hobby, Root Directory: `gate-app`):**
   - Env var: `BACKEND_API_URL=https://<domain-backend-vercel>` (mem-proxy `/api/:path*` same-origin agar cookie `tixflow_scanner_token` aman di Safari iOS & Chrome Android tanpa isu third-party cookie).
   - Hanya berisi portal login kode akses + kamera QR scanner + riwayat scan (tanpa katalog/navbar/footer web utama) dan mendukung *Add to Home Screen* (`manifest.webmanifest`).

### URL Layanan Lokal
- **Frontend Web Utama (Next.js):** http://localhost:3000
- **Web Gate Scanner Mandiri (`gate-app/`):** http://localhost:3001
- **Backend API:** http://localhost:4000
- **Swagger UI:** http://localhost:4000/api/docs
- **PostgreSQL 16:** `localhost:5432`

### Akun Demo (Seed Manual Nonproduksi)
Startup container tidak lagi menjalankan seed secara otomatis. Untuk mengisi data demo pada database nonproduksi yang belum memiliki order, jalankan `ALLOW_DEMO_SEED=true npm run prisma:seed` di `backend/`.
| Role | Email | Password | Keterangan |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | `developer@tixflow.test` | `Developer123!` | Developer / Super Admin (buat event + EO, monitor pembayaran penuh, kontrol akun & scanner). Untuk produksi/Neon yang sudah ada transaksi, gunakan `SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... npm run admin:provision` di `backend/`. |
| `PANITIA` | `panitia@tixflow.test` | `Panitia123!` | Admin Event (Dashboard event kelolaan, transaksi net EO, kode scanner & Scan QR) |
| `PARTICIPANT` | `peserta@tixflow.test` | `Peserta123!` | Akun penonton untuk tes booking, checkout & E-Ticket |
| `PARTICIPANT` | `audience@tixflow.test` | `Audience123!` | Akun latar belakang pemilik `429` kursi demo ter-booking di 10 stadion World Tour |

### Catatan Pengembangan & Roadmap Berikutnya
- **Status Uji Otomatis Terbaru:** Backend **146/146 test Vitest lulus** (14 file test mencakup keamanan pembayaran, kursi stadion, idempotensi, Midtrans Snap, RBAC 3 tingkat, Monitor Pembayaran, Gate Scanner, dan isolasi `GATE_ORIGIN`), `tsc --noEmit` & `next build` pada `frontend/` (`11/11` rute) serta `gate-app/` (`/` + `/manifest.webmanifest`) lulus bersih, dan scan UTF-8 ketat 0 error.
- **Fase Berikutnya — Perbaikan Tampilan Mobile (`390×844`):** Audit visual mobile lengkap (P0–P3 untuk `/`, `/events/[id]`, `/admin/dashboard`, `/admin/scan`, `/checkout`) sudah didokumentasikan di [docs/mobile.md](docs/mobile.md) dan siap dieksekusi setelah tes kamera `/gate` di HP.
- **Jangan** jalankan `npm run build` di `frontend/` saat `next dev` sedang berjalan (bisa menimpa `.next/` dan menyebabkan 404 CSS/JS). Gunakan `npm run typecheck` selama pengembangan.
- Setelah mengubah `tailwind.config.ts`, restart `next dev`.
- Selalu akses frontend lokal melalui **`http://localhost:3000`** (bukan `127.0.0.1:3000`) agar sesuai dengan `CORS_ORIGIN` backend. Jika Chrome menyimpan cache chunk dev lama dari proyek Next.js lain pada port `3000`, tekan **`Ctrl+Shift+R`**.
- Detail riwayat perubahan & spesifikasi desain tersimpan di [docs/HANDOFF.md](docs/HANDOFF.md) dan `docs/superpowers/specs/`.

---

## Bukti Hasil Concurrency & Flow Test

### 1. Tier Booking & Double Check-in ([test-concurrency.ts](backend/scripts/test-concurrency.ts))
```text
Firing 10 parallel POST /api/tickets/book requests...
--- Booking Summary ---
201 Created:         1
409 Conflict:        9
Other statuses:      0
remaining_quota:     0
Tickets in DB:       1

Firing 2 parallel POST /api/tickets/checkin requests...
--- Check-in Summary ---
200 OK:              1
409 Conflict:        1
Final ticket status: USED

PASS: Concurrency control (0 overselling, 0 double check-in) verified.
```

### 2. Seat-Level Concurrency & Payment Hold E2E (Live PostgreSQL 16)
- **2 request paralel** ke kursi kosong `A1-01` → **1 × `201 Created`**, **1 × `409 Conflict` (`Kursi A1-01 sudah dipesan orang lain`)**.
- **Alur Checkout Hold 10 Menit:**
  - `POST /api/orders` (`V1-01`) → `201 PENDING_PAYMENT`, kuota turun `17 → 16`, kursi muncul di `heldSeats`.
  - Hold ganda pada `V1-01` → `409 Conflict (sedang dalam proses pembayaran pembeli lain)`.
  - `POST /api/orders/:id/cancel` → `200 CANCELLED`, kuota kembali `16 → 17`, hilang dari `heldSeats`.
  - Order ulang + `POST /api/orders/:id/pay` (`QRIS`) → `200 PAID`, E-Ticket `V1-01` masuk `GET /api/tickets/my` & pindah ke `bookedSeats`.
- **Alur Multi-Tiket Lokal (`quantity: 2` pada *Tulus — Festival Lokal*):**
  - `POST /api/orders` (`qty: 2`) → `201 Created` (`amount: 500000`, `adminFee: 13000`), kuota turun `119/120 → 117/120`.
  - `POST /api/orders/:id/cancel` → `200 OK`, kuota kembali utuh `117/120 → 119/120`.
