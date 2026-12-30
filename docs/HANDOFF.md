# TixFlow — Handoff Snapshot (Post-Redesign & World Tour Pivot)

Dokumen ini merangkum kondisi terkini proyek **TixFlow** agar bisa langsung dilanjutkan setelah `/compact` tanpa kehilangan konteks keputusan desain, data, maupun runtime.

> **Tanggal snapshot:** 29 Desember 2026
> **Lokasi repo:** `c:\coding kerjaan\TixFlow FULLSTACK\TixFlow`
> **Video referensi UI:** `c:\coding kerjaan\TixFlow FULLSTACK\Refrensi\a243d128d38e78c3536a8cceeeb4d48c.mp4`

---

## 1. Konsep & Arsitektur Terkini
- **Konsep produk:** Berubah dari event kampus menjadi platform **World Tour (BTS, MCR, A7X, The Beatles) & Konser Lokal Indonesia** dengan filter:
  - Skala konser: `ALL`, `WORLD TOUR`, `TIKET LOKAL`
  - **Provinsi tempat tinggal** (seluruh provinsi Indonesia, lengkap dengan jumlah konser aktif per provinsi)
  - **Pencarian band & alias** (`BTS`, `MCR`, `A7X`, `Beatles`, `Tulus`, `Padi`, `Iwan Fals`, `Denny Caknan`, nama kota, genre)
  - **Filter bulan jadwal** & **modal `Jadwal Band & Konser`** kronologis
- **Backend & kontrak API tetap 100% utuh (tidak diubah):**
  - Express + TypeScript + Prisma + PostgreSQL 16 (`FOR UPDATE` row locking anti-overselling & atomic `updateMany` QR check-in)
  - Auth: HTTP-Only JWT cookie (`tixflow_token`), RBAC `PARTICIPANT` vs `PANITIA`
  - Tidak ada perubahan pada `backend/src/`, `frontend/src/lib/api.ts`, `frontend/src/context/AuthContext.tsx`, maupun `frontend/src/types/api.ts`.

---

## 2. Keputusan UI/UX & Preferensi User yang Sudah Final
- **Tema:** PS5-style Cinematic Dark UI (`#0D1017` canvas, `#11151E` / `#131722` panels, aksen electric blue `#3B82F6` untuk World Tour, emerald untuk Tiket Lokal).
- **Tipografi (pengganti `Inter`):**
  - `font-display`: **`Barlow Condensed`** (`600/700/800`) — judul konser, nama artis di card, headline halaman, angka KPI besar.
  - `font-sans`: **`DM Sans`** (`400/500/600/700`) — isi, deskripsi, venue, kontrol UI.
  - `font-mono`: **`JetBrains Mono`** (`400/500/600`) — jam live, harga/kuota tabular, UUID tiket.
- **Katalog `/` (`frontend/src/app/page.tsx`):**
  - **Grid 5 card per baris** (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-5`), ukuran seragam `aspect-square`.
  - **TANPA border kotak & TANPA sliding border (`layoutId` ring dihapus karena glitch garis vertikal saat hover cepat).**
  - Efek highlight hover/focus: lift & scale (`-translate-y-2 scale-[1.045]`), kontras terang vs redup (`opacity-100 brightness-105` vs `opacity-55 brightness-75`), shadow dalam, plus **garis aksen tipis 2px di sisi bawah card** (biru World Tour / emerald Lokal).
  - **Scroll-up full-screen grid:** saat scroll ke bawah, judul hero awal memudar/menghilang, backdrop menggelap (`opacity-90`), dan grid card naik memenuhi layar tepat di bawah sticky filter bar.
  - Hero backdrop pakai `<AnimatePresence initial={false}>` agar crossfade tumpang tindih mulus tanpa kedip hitam; `scrollIntoView` hanya aktif untuk navigasi keyboard agar hover tidak loncat.
  - Footer otomatis tersembunyi di `/` (`Footer.tsx` return `null`).
  - Bar bawah fixed dengan `pl-14` agar tidak tertindih indikator dev Next.js (`N`).
- **Header & Filter Bar minimalis:**
  - `Navbar.tsx`: menu tengah disembunyikan saat user belum login (logo `TIXFLOW` pulang ke `/`). Saat sudah login, navigasi tampil sebagai **ikon-only console glyphs** tanpa label bertumpuk.
  - Filter kanan di `/` diringkas menjadi **4 ikon bulat kaca**: `Search` (expandable input), `MapPin` (popover Provinsi), `CalendarDays` (popover Bulan Jadwal), `CalendarClock` (buka modal Jadwal Band) + *removable chips* hanya muncul saat filter aktif.
- **Alur 3-Stage (`CinematicEventDetail.tsx`):**
  - Stage 1 (Catalog Grid) → Stage 2 (Full-bleed Overview + 4-column metrics + sharp white-outlined CTA) → Stage 3 (Split-screen `63% / 37%` dengan tab `PILIH TIKET`, `DOKUMENTASI`, `KETENTUAN`, gliding white row selector `layoutId="ps5-active-row"`, booking langsung di panel kanan).
  - Mendukung keyboard: `←/→` pindah kolom, `↑/↓` pindah baris (grid) / pilih tier (Stage 3), `Enter` buka overview/detail, `B` langsung ke Pilih Tiket, `Esc` kembali.
- **QR Code (`TicketCard.tsx`):** selalu di dalam kontainer **putih murni (`bg-white`)** agar kamera scanner mudah membaca, lengkap dengan modal perbesar QR, unduh PNG, dan salin UUID.

---

## 3. Aset Foto Konser Asli (0 AI-Generated)
Tersimpan lokal di `frontend/public/images/concerts/` (**25 file**, semua terunduh dari **Wikimedia Commons**, ukuran `> 15KB`, sudah diverifikasi valid):
- **BTS (4):** `bts-cover.jpg` (Wembley Stadium 2019), `bts-doc-1.jpg`, `bts-doc-2.jpg`, `bts-doc-3.jpg`
- **My Chemical Romance / MCR (4):** `mcr-cover.jpg` (Fenway Park 2025), `mcr-doc-1.jpg`, `mcr-doc-2.jpg`, `mcr-doc-3.jpg`
- **Avenged Sevenfold / A7X (4):** `a7x-cover.jpg` (Rock im Park 2018), `a7x-doc-1.jpg`, `a7x-doc-2.jpg`, `a7x-doc-3.jpg`
- **The Beatles (4):** `beatles-cover.jpg` (konser 1964), `beatles-doc-1.jpg`, `beatles-doc-2.jpg`, `beatles-doc-3.jpg`
- **Lokal Indonesia (9):** `local-tulus.jpg`, `local-padi.jpg`, `local-iwanfals.jpg`, `local-denny.jpg`, `local-bali-fest.jpg`, `local-jogja-indie.jpg`, `local-crowd-1.jpg`, `local-crowd-2.jpg`, `local-stage-3.jpg`

> Catatan: koneksi Chrome remote debugging (`chrome_devtools`) sempat timeout saat dipanggil (`list_pages`), sehingga seluruh foto asli diambil via Wikimedia Commons API lalu disimpan lokal.

---

## 4. Database Seed & Akun Demo
Diperbarui di `backend/prisma/seed.ts` dan sudah dijalankan ke PostgreSQL live (`tixflow-db`):
- **4 event kampus lama sudah dihapus** beserta tiket test yang menempel padanya.
- **10 konser aktif:**
  - **World Tour (4):** BTS (`DKI Jakarta`), My Chemical Romance / MCR (`DKI Jakarta`), Avenged Sevenfold / A7X (`DKI Jakarta`), The Beatles Legacy Symphony (`Banten`).
  - **Tiket Lokal (6):** Tulus (`Jawa Barat`), Padi Reborn (`Jawa Timur`), Iwan Fals (`Sulawesi Selatan`), Denny Caknan & Happy Asmara (`Jawa Tengah`), Bali Sunset Music Fest (`Bali`), Jogja Indie Showcase (`DI Yogyakarta`).
- **Akun Demo:**

| Role | Email | Password | Akses |
| :--- | :--- | :--- | :--- |
| `PANITIA` (Admin/Promotor) | `panitia@tixflow.test` | `Panitia123!` | `/admin/dashboard` (form sudah ada toggle `World Tour / Tiket Lokal` + dropdown `Provinsi`), `/admin/scan` |
| `PARTICIPANT` (User/Penonton) | `peserta@tixflow.test` | `Peserta123!` | Booking tiket & `/my-tickets` |

---

## 5. Status Layanan & Runtime Pitfalls (Penting!)
- **Frontend:** Berjalan di Windows host via `npm run dev` (`http://localhost:3000`).
- **Backend & PostgreSQL:** Docker container berada di dalam **WSL2 `Ubuntu-24.04`** (bukan Docker Desktop Windows):
  - `tixflow-db` → port `5432`
  - `tixflow-backend` → port `4000` (`http://localhost:4000/api/health`, `http://localhost:4000/api/events`, Swagger di `/api/docs`)
  - **JANGAN nyalakan container `tixflow-frontend` lama** agar tidak bentrok port `3000` dan tidak menampilkan UI putih lama.
  - **WSL2 auto-stop pitfall:** jika tidak ada proses WSL yang terbuka, WSL2 menghentikan container (`SIGTERM`). Saat ini ada keepalive daemon `wsl -d Ubuntu-24.04 -- bash -lc "while true; do sleep 3600; done"`.
- **Re-seed ulang ke DB Docker dari WSL:**
  ```powershell
  Set-Location "c:\coding kerjaan\TixFlow FULLSTACK\TixFlow\backend"
  npm run build:seed
  wsl -d Ubuntu-24.04 -- bash -lc "docker cp '/mnt/c/coding kerjaan/TixFlow FULLSTACK/TixFlow/backend/dist/seed.js' tixflow-backend:/app/dist/seed.js && docker exec tixflow-backend node dist/seed.js"
  ```
- **Next.js pitfalls:**
  - **Jangan jalankan `npm run build` saat `npm run dev` sedang berjalan** — akan menimpa `.next/` dan membuat CSS/JS jadi `404` (HTML polos). Jika terlanjur terjadi: stop dev server, hapus `frontend/.next`, jalankan ulang `npm run dev`.
  - **Setelah mengedit `tailwind.config.ts`, selalu restart `next dev`** agar class custom seperti `.font-display` ter-compile.
  - Gunakan `node -e "fetch(...)"` (bukan PowerShell `Invoke-WebRequest`) untuk mengecek `localhost:3000` / `localhost:4000`.
- **Dependency baru:** `framer-motion` sudah terpasang di `frontend/package.json`.

---

## 6. Peta File Utama yang Diubah / Dibuat
- **Config & Global:**
  - `frontend/package.json` (`+ framer-motion`)
  - `frontend/tailwind.config.ts` (`fontFamily: sans, display, mono`)
  - `frontend/src/app/layout.tsx` (`Barlow_Condensed`, `DM_Sans`, `JetBrains_Mono`, metadata konser)
  - `frontend/src/app/globals.css` (dark base, `.hud-scroll`, `.no-scrollbar`, `#tixflow-qr-reader`)
- **Data & Visual Helper:**
  - `frontend/src/lib/eventVisuals.ts` (`CONCERT_SCOPES`, `INDONESIAN_PROVINCES`, `extractProvince`, `matchesBandSearch`, `getEventMonthKey`, `formatMonthLabel`, metadata 10 konser & 25 foto asli)
  - `backend/prisma/seed.ts` (10 konser World Tour & Lokal + cleanup 4 event kampus)
- **Komponen:**
  - `frontend/src/components/Navbar.tsx` (HUD jam mono + wordmark `font-display` + icon-only center switcher saat login)
  - `frontend/src/components/Footer.tsx` (hide di `/`, dark minimal di route lain)
  - `frontend/src/components/CinematicEventDetail.tsx` (baru — Stage 2 Overview & Stage 3 Split-Screen 63/37)
  - `frontend/src/components/TicketCard.tsx` (dark obsidian + QR box putih murni + modal + download PNG)
  - `frontend/src/components/QrScannerPanel.tsx` (dark HUD corners + manual UUID)
  - `frontend/src/components/StateViews.tsx` & `frontend/src/components/StatusBadge.tsx` (dark theme)
- **Halaman:**
  - `frontend/src/app/page.tsx` (5-col borderless hover grid, scroll-up full screen, 4 icon-only filter controls + modal Jadwal Band)
  - `frontend/src/app/events/[id]/page.tsx` (render `CinematicEventDetail`)
  - `frontend/src/app/my-tickets/page.tsx`
  - `frontend/src/app/login/page.tsx` (`bts-cover.jpg`) & `frontend/src/app/register/page.tsx` (`a7x-cover.jpg`)
  - `frontend/src/app/admin/dashboard/page.tsx` (Dashboard Promotor + toggle `World Tour / Tiket Lokal` + dropdown `Provinsi`)
  - `frontend/src/app/admin/scan/page.tsx`

---

## 7. Status Verifikasi Terakhir & Ide Langkah Berikutnya
- **Verifikasi terakhir:**
  - `npm run typecheck` di `frontend/` → **exit code 0**.
  - `GET http://localhost:3000` → **HTTP 200**, CSS (`80.036` bytes) → **HTTP 200**, `.font-display`, `Barlow`, `DM Sans`, `JetBrains` semua aktif.
  - `GET http://localhost:4000/api/events` → **HTTP 200**, **10 konser** aktif (0 event kampus).
  - `frontend/public/images/concerts/` → **25 foto**, **0 rusak**.
- **Hal yang belum dilakukan (opsional jika diminta nanti):**
  - Rebuild image Docker `tixflow-backend` & `tixflow-frontend` jika user ingin menjalankan full-stack lewat `docker compose up --build` (saat ini seed sudah di-copy ke container berjalan, dan frontend jalan via `npm run dev`).
  - Uji alur booking end-to-end & QR scan langsung di browser dengan akun demo.
  - Rapikan warning 2 lockfile (`TixFlow/package-lock.json` dan `frontend/package-lock.json`) jika diperlukan.
  - Pastikan semua halaman (terutama `login`, `register`, `my-tickets`, `admin/dashboard`, `admin/scan`) dicek visual langsung oleh user.
