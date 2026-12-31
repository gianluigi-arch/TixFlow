# Audit & Rencana Perbaikan Tampilan Mobile (`390×844`) — TixFlow

**Tanggal Audit:** 30 Desember 2026  
**Target Live URL:** `https://tixflow-ochre.vercel.app`  
**Viewport Uji:** `390 × 844 px` (iPhone 14 Portrait, `deviceScaleFactor: 3`, `isMobile: true`, `hasTouch: true`, Dark & Light Mode)  
**Status:** ✅ **Selesai diimplementasikan (31 Desember 2026)** — Seluruh 12 temuan P0–P3 sudah diperbaiki (`/` filter & search row, compact bottom HUD, harga 2-baris anti-truncate, Hero spacing, `/events/[id]` KPI anti-truncate & denah stadion scrollable, `/admin/dashboard` tooltip clamp + 2×2 KPI + collapsible directory, `/admin/scan` centered idle camera, `/checkout` copy).

---

## Ringkasan Celah Visual Mobile (Urutan Prioritas P0 → P3)

### 🔴 P0 — Kritis (Merusak Layout / Menutup Konten / Harga Terpotong)

1. **Beranda (`/`) — Inline Search menghancurkan baris kategori menjadi kolom sempit 6 baris (~190px)**
   - **Gejala:** Saat tombol ikon *Search* (`aria-label="Cari band atau artis"`) diklik pada lebar `390px`, input pencarian melebar inline di sisi kanan dan menggencet container kategori (`ALL`, `WORLD TOUR`, `FESTIVAL`, `TIKET LOKAL`) hingga lebar ~70–80px sehingga wrap menjadi **6 baris vertikal**. Total tinggi header + sub-header membengkak jadi **~250px** (~30% layar) dan menutup baris pertama kartu konser.
   - **Target Perbaikan:**
     - Pada `< sm`, buat baris kategori horizontal scrollable (`flex-nowrap overflow-x-auto no-scrollbar`) atau pisahkan menjadi baris sendiri.
     - Saat Search aktif di mobile, tampilkan input search **full-width** (menggantikan atau tepat di bawah baris kategori), bukan berbagi satu `flex-row` dengan pill kategori.

2. **Beranda (`/`) — Bottom Fixed HUD / Keyboard Dock (~115px) memotong tombol CTA Hero (`JADWAL BAND & TUR`)**
   - **Gejala:** Bar bawah (`SEMUA CARD (33)` / `KEMBALI KE HERO` + `1 / 33 KONSER` + hint keyboard `←/→ NAVIGATE`, `ENTER DETAILS`, `B PILIH TIKET`) membungkus jadi **3 baris** setinggi ~115px di `390px` dan **memotong separuh tombol sekunder `JADWAL BAND & TUR`** di layar Hero. Hint keyboard desktop tidak relevan untuk layar sentuh.
   - **Target Perbaikan:**
     - Sembunyikan shortcut keyboard desktop di mobile (`hidden md:flex`), sisakan 1 baris compact (~48px) berisi tombol toggle `SEMUA CARD` / `KEMBALI KE HERO` + counter `1 / 33 KONSER`.
     - Kurangi ruang vertikal kosong Hero di mobile dan pastikan padding bawah aman (`pb-20`+) agar seluruh CTA Hero tampil utuh di atas bottom bar.

3. **Beranda (`/`) — Harga tiket terpotong (`...`) di semua kartu konser grid 2-kolom**
   - **Gejala:** Di lebar `390px`, grid 2-kolom (~172px/kartu) menggabungkan tanggal, jam, dan harga dalam 1 baris `truncate` (mis. `24 Jan 2027, 19.30 • Rp 250....`, `14 Feb 2027, 19.00 • Rp 1.650...`), sehingga angka harga tidak pernah terbaca penuh.
   - **Target Perbaikan:**
     - Pisahkan **Tanggal** (baris 1, format ringkas) dan **Harga** (baris 2, bold `Rp 1.650.000` penuh tanpa truncate) pada tampilan mobile.

4. **Detail Konser (`/events/[id]`) — KPI Card `Mulai Dari` terpotong (`Rp 1.650....`) & `Kuota Tersedia` patah baris**
   - **Gejala:** Pada grid 2-kolom Bento KPI di `390px` (~172px/kartu):
     - Kartu `Mulai Dari`: nominal 7 digit (`Rp 1.650.000`) terpotong menjadi `Rp 1.650....`.
     - Kartu `Kuota Tersedia`: label terpecah 2 baris karena berdesakan dengan badge `79% tersisa`, dan angka `177 / 225` patah (`177 /` di atas, `225` turun ke bawah).
   - **Target Perbaikan:**
     - Pakai `grid-cols-1 sm:grid-cols-2` **atau** kecilkan ukuran angka di mobile (`text-lg sm:text-2xl whitespace-nowrap`) dan pisahkan posisi badge agar `177 / 225` dan `Rp 1.650.000` tampil utuh 1 baris.

---

### 🟠 P1 — Tinggi (Usability Mobile Terganggu / Overflow di Dalam Kartu)

5. **Admin Dashboard (`/admin/dashboard`) — Tooltip grafik 12 bulan meluber keluar batas kartu pada `Jan` & `Des`**
   - **Gejala:** Saat bar `Jan` diklik, tooltip `Rp 250.000` yang diposisikan centered meluber ~12px melewati border kiri kartu (untuk nominal 9 digit seperti `Rp 231.350.000` di `Jan`/`Des`, tooltip akan terpotong keluar viewport `390px`).
   - **Target Perbaikan:**
     - Clamp alignment tooltip: `index <= 1` → `left-0 translate-x-0`, `index >= 10` → `right-0 left-auto translate-x-0`, bulan tengah tetap centered.

6. **Detail Konser World Tour (Tab `Pilih Tiket`) — Denah Stadion SVG terlalu kecil untuk dibaca/ditekan**
   - **Gejala:** SVG muat dalam `390px` tanpa overflow, tapi teks blok (`Z12A 6/10`, `V1 3/6`) mengecil ke ~4–5px dan target sentuh blok stadion hanya ~25–35px × 14–22px (di bawah standar sentuh 44×44px). Judul header peta terpotong (`...GELORA BUNG KARNO...`) dan copy masih desktop-centric (`"Arahkan kursor..."`).
   - **Target Perbaikan:**
     - Bungkus SVG di container `overflow-x-auto` dengan `min-w-[560px]` (atau kontrol zoom `+ / -`) + petunjuk sentuh mobile (`"Geser denah & ketuk blok"`).

7. **Beranda (`/`) — Sub-bar kategori 2 baris + auto-scroll memotong bagian atas kartu baris pertama**
   - **Gejala:** Baris filter wrap jadi 2 baris (~76px, total sticky header ~136px). Saat CTA `JELAJAHI 33 KONSER` diklik, scroll mendarat terlalu tinggi sehingga ~35px bagian atas kartu baris pertama (*Tulus*, *Padi Reborn*) tertutup sticky filter bar.
   - **Target Perbaikan:**
     - Tambahkan `scroll-mt-36` (disesuaikan dengan tinggi sticky header + sub-bar) pada container daftar konser.

---

### 🟡 P2 — Sedang (Kerapihan Visual & UX Touch Mobile)

8. **Beranda (`/`) — Hero spacing vertikal berlebihan (~240px) & pill badge atas pecah 2 baris**
   - **Gejala:** Badge `• LIVE SEASON 2027 • 33 KONSER & FESTIVAL • 16 PROVINSI` pecah 2 baris canggung; ruang kosong vertikal mendorong tombol CTA ke bawah hingga bertabrakan dengan bottom dock.
   - **Target Perbaikan:** Padatkan padding/min-height Hero di `< sm` dan rapikan isi badge agar 1 baris atau 2 baris seimbang.

9. **Beranda (`/`) — Kartu konser non-aktif terlalu redup di Dark Mode & footer provinsi mepet**
   - **Gejala:** Di Dark Mode hanya 1 kartu aktif yang terang penuh, 32 kartu lain tampak redup (sisa perilaku hover/keyboard desktop). Metadata bawah (`SULAWESI SELATAN   210 sisa`) hanya menyisakan gap ~6px.
   - **Target Perbaikan:** Hilangkan dimming berlebih pada `< md`, beri `min-w-0 truncate` pada nama provinsi + `gap-2` + `shrink-0` pada counter sisa tiket.

10. **Admin Dashboard (`/admin/dashboard`) — Nested scroll `DAFTAR KONSER` & 4 KPI card 1-kolom panjang**
    - **Gejala:** `DAFTAR KONSER (33)` memakai container `max-h` scroll internal yang memotong kartu ke-4 dan berpotensi *scroll-trapping* di HP. 4 KPI card menumpuk 1 kolom penuh (~550px tinggi).
    - **Target Perbaikan:** Ubah KPI card mobile menjadi `grid-cols-2` dan hilangkan nested `max-h` scroll di `< lg` (atau gunakan pagination / tombol "Muat Lebih Banyak").

11. **Gate Scanner (`/admin/scan`) — Kotak preview kamera non-aktif terlalu tinggi (~420px)**
    - **Gejala:** Area `KAMERA BELUM AKTIF` memiliki ~280px ruang hitam kosong di atas karena ikon + teks menempel di bagian bawah kotak.
    - **Target Perbaikan:** Gunakan `aspect-square max-h-[300px]` saat kamera idle dan pusatkan konten empty state secara vertikal (`flex flex-col items-center justify-center inset-0`).

---

### 🟢 P3 — Minor (Copywriting & Polish)

12. **Checkout (`/checkout/[orderId]`)**
    - Copy panduan masih menyebut *"di sebelah kanan"*, padahal di mobile panel Ringkasan Pesanan berada **di bawah**.
    - Tambah sedikit jarak antara heading `KANAL PEMBAYARAN MIDTRANS SNAP` dan badge `SANDBOX GATEWAY`.

---

## Halaman yang Sudah Lulus Bersih di Mobile (`390×844`)
- `/login` & `/register` (zero overflow, form nyaman ditekan)
- `/my-tickets` (`TicketCard`, tab filter, tombol QR/Unduh/Salin, modal `Perbesar QR`)
- `/checkout/[orderId]` (layout utama, stepper 3 langkah, timer, kanal Midtrans Snap)
- Strip foto Guest Star pada detail konser Festival (grid lingkaran 4×2 rapi)
- Modal Jadwal Band & Konser serta Popover Filter Provinsi
- Top Navbar + Drawer menu mobile

---

## Catatan Tambahan Saat Eksekusi Nanti
- Saat perbaikan mobile dikerjakan setelah fitur **Sistem Manajemen Akses Bertingkat**, pastikan **halaman baru** (`Super Admin Dashboard`, `Monitor Pembayaran & Rekonsiliasi`, `Kelola Kode Akses Scanner`, dan halaman `/gate` Petugas Scan Hari-H) langsung dibangun **mobile-first** (khususnya `/gate` & `/admin/scan` yang 99% dipakai petugas lewat HP!).
