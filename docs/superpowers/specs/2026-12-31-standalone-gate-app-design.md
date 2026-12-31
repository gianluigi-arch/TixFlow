# Desain Aplikasi Web Terpisah — TixFlow Gate (`gate-app/`)

**Tanggal:** 2026-12-31  
**Status:** Approved  
**Terkait:** `docs/superpowers/specs/2026-12-31-tiered-access-scanner-payments-design.md`

---

## 1. Tujuan & Alasan
Petugas scan barcode Hari-H harus mendapatkan **link web kerja yang terpisah sepenuhnya** dari web utama penonton (`tixflow-ochre.vercel.app`). Saat petugas membuka link tersebut di HP, mereka langsung masuk ke halaman khusus kerja gerbang (input Kode Akses + Nama Petugas → Kamera Scan QR + Riwayat Scan) tanpa melihat katalog konser, tombol login/daftar penonton, maupun navbar/footer web utama.

## 2. Lingkup & Batasan
- **Goals:**
  - Aplikasi web mandiri super ringan di folder `gate-app/` (Next.js 15 App Router, port lokal `:3001`), di-deploy sebagai project Vercel terpisah (mis. `https://tixflow-gate.vercel.app`, tetap **100% gratis tanpa kartu**).
  - Cookie sesi petugas (`tixflow_scanner_token`, `HttpOnly; Secure; SameSite=Lax`) tetap bekerja andal di iOS Safari & Android Chrome dengan memanfaatkan **same-origin `/api/:path*` rewrite** di `gate-app/next.config.ts` ke `BACKEND_API_URL`.
  - Backend mengizinkan origin kedua secara ketat melalui env opsional `GATE_ORIGIN` (wajib HTTPS exact origin di produksi, tanpa wildcard/path) dan **membatasi akses tulis dari `GATE_ORIGIN` hanya ke rute gerbang** (`/api/gate/*` & `/api/tickets/checkin`) agar tidak bisa memanggil rute publik/admin/pembayaran dari domain gate.
  - Web utama (`frontend/`) dibersihkan: tombol `/gate` di halaman `/login` dihapus, tampilan scanner di `/gate` dipindahkan keluar (jika `NEXT_PUBLIC_GATE_APP_URL` terisi, `/gate` me-redirect ke web gate dengan query `?code=...`; jika tidak, tampilkan 404), dan tombol **"Salin Link Gate"** di `ScannerCodesPanel.tsx` otomatis membentuk URL ke `NEXT_PUBLIC_GATE_APP_URL` (`https://<domain-gate>/?code=TXF-XXXX-XXXX`).
  - Mempertahankan Warm Obsidian Dark / Warm Cream Light DNA (semantic CSS variables), menyertakan PWA `manifest.webmanifest` (bisa *Add to Home Screen* di HP petugas), memperbaiki guard unmount kamera saat logout mendadak di `QrScannerPanel`, dan merapikan bingkai kamera mobile (`aspect-square max-h-[300px]`).
- **Non-Goals:**
  - Tidak mengubah skema database Neon (tetap 8 migrasi aktif) maupun kontrak payload API `/api/gate/*` dan `/api/tickets/checkin`.
  - Tidak menambahkan input Gate pada form redeem (tetap **Kode Akses + Nama Petugas** saja).
  - Tidak mengubah halaman `/admin/scan` milik `PANITIA`/`SUPER_ADMIN` di web utama.
- **Anti-Goals:**
  - Tidak membocorkan navigasi web utama (katalog, checkout, login penonton) ke `gate-app/`.
  - Tidak memakai `SameSite=None` cross-site cookie yang rawan diblokir browser mobile.

## 3. Pendekatan yang Dipertimbangkan
1. **Opsi A — Folder Mandiri `gate-app/` + Project Vercel Sendiri *(Dipilih)***  
   Pemisahan penuh pada domain, bundle, UI shell, dan deployment. Paling ringan untuk HP petugas dan paling bersih secara keamanan origin. *Trade-off:* menambah 1 folder kecil & 1 project Vercel (~2 menit setup).
2. **Opsi B — 2 Domain pada 1 Project `frontend/` via `middleware.ts` *(Ditolak)***  
   Tidak membuat folder baru, tetapi bundle tetap bercampur dengan web utama dan routing host-based lebih rapuh saat dirawat.

## 4. Arsitektur & Detail Perubahan

### 4.1 Backend (`backend/`)
- **`src/config/envSchema.ts`:** Tambah env opsional `GATE_ORIGIN` (validasi `exactOrigin`, di `NODE_ENV=production` wajib `https://` tanpa path/wildcard).
- **`src/app.ts`:** Konfigurasi `cors()` memakai fungsi dinamis yang mengizinkan `env.CORS_ORIGIN` dan (jika diset) `env.GATE_ORIGIN`.
- **`src/middlewares/productionOrigin.ts`:**
  - `Origin === env.CORS_ORIGIN` → diizinkan untuk semua endpoint.
  - `env.GATE_ORIGIN && Origin === env.GATE_ORIGIN` → **hanya** diizinkan pada endpoint gerbang (`/api/gate/` dan `/api/tickets/checkin`, metode write seperti `POST`); request tulis ke `/api/orders`, `/api/admin`, `/api/auth`, `/api/events` tetap ditolak `403`.
- **Test (`tests/production-config.test.ts`):** Tambah test validasi `GATE_ORIGIN` (terima HTTPS, tolak HTTP/wildcard/path di prod) dan test `productionOrigin` (izinkan `GATE_ORIGIN` ke `/api/gate/*` & `/api/tickets/checkin`, tolak `GATE_ORIGIN` ke `/api/auth/logout` dan `/api/admin/*`).

### 4.2 Aplikasi Mandiri Petugas (`gate-app/`)
- **Struktur Ringkas:**
  - `package.json` (`next@15.3.0`, `react@19`, `html5-qrcode`, `lucide-react`, `tailwindcss@3.4`, `typescript`) — script `dev` di port `3001`, `typecheck`, `build`.
  - `next.config.ts` — rewrite `/api/:path*` → `${BACKEND_API_URL}/api/:path*`.
  - `src/app/layout.tsx` & `globals.css` — Google Fonts stylesheet (`Barlow Condensed`, `DM Sans`, `JetBrains Mono`), tema Warm Obsidian/Cream dengan toggle ringan tanpa flash, tanpa Navbar/Footer web utama.
  - `src/app/manifest.ts` — PWA metadata (*TixFlow Gate — Scanner Hari-H*, `display: "standalone"`).
  - `src/lib/gateApi.ts` — klien ringan khusus 4 endpoint (`/api/gate/redeem`, `/api/gate/session`, `/api/gate/logout`, `/api/tickets/checkin` dengan header `X-TixFlow-Actor: scanner`).
  - `src/components/GateHeader.tsx` — bar minimalis: logo **TixFlow Gate**, badge nama petugas & sisa waktu aktif (saat login), tombol tema & **Keluar**.
  - `src/components/QrScannerPanel.tsx` — kamera belakang (`environment`), bingkai mobile kompak (`aspect-square max-h-[300px]`), guard unmount saat `scanner.start()` in-flight, haptic feedback ringan (`navigator.vibrate`), dan fallback input UUID manual.
  - `src/app/page.tsx` — langsung form **Kode Akses (`TXF-XXXX-XXXX`, `autoCapitalize="characters"`, `spellCheck={false}`, pre-fill `?code=`) + Nama Petugas** jika belum login, atau langsung ruang kerja **Kamera Scan QR + Hasil Validasi + Riwayat 20 Scan Terakhir** jika sesi aktif.

### 4.3 Pembersihan Web Utama (`frontend/`)
- **`src/app/login/page.tsx`:** Hapus kotak tautan *"Petugas scan gerbang Hari-H? Masuk pakai Kode Akses"*.
- **`src/components/admin/ScannerCodesPanel.tsx`:** Bentuk link salin menggunakan `process.env.NEXT_PUBLIC_GATE_APP_URL` (dengan fallback `http://localhost:3001` di lokal) sehingga menghasilkan `https://<domain-gate>/?code=TXF-XXXX-XXXX`. Ubah label tombol menjadi **"Salin Link Web Gate"**.
- **`src/app/gate/page.tsx`:** Ganti UI scanner dengan redirect bersih ke `NEXT_PUBLIC_GATE_APP_URL` (meneruskan `?code=...`) bila env terpasang, atau tampilkan pesan singkat bahwa akses petugas berada di link web gate terpisah (tanpa memuat komponen scanner di web utama).

### 4.4 Deploy Cloud (Vercel — 100% Gratis)
1. Deploy project Vercel baru **`tixflow-gate`** (Root Directory: `gate-app`), set `BACKEND_API_URL=https://tixflow-backend-two.vercel.app`.
2. Update project **`tixflow-backend`**: tambah `GATE_ORIGIN=https://<domain-tixflow-gate>` lalu redeploy.
3. Update project **`tixflow`**: tambah `NEXT_PUBLIC_GATE_APP_URL=https://<domain-tixflow-gate>` lalu redeploy.
4. Uji live di domain gate baru: redeem kode, cek kamera, scan/validasi tiket, dan pastikan tidak ada navigasi web utama.
