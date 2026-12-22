# Dashboard Monitoring DASIS TA 2026/2027

Dashboard analitik Data Siswa (DASIS) TA 2026/2027 tanpa dependensi eksternal (`zero npm install`), dilengkapi dukungan **3 mode jalan**:

1. **Google Apps Script (Web App)**: membaca langsung Google Sheets (termasuk sheet yang dilindungi/view-only).
2. **Node.js + SQLite Native (`node:sqlite`)**: server produksi dengan login, RBAC, dan upload CSV permanen.
3. **Static HTML**: pratinjau cepat langsung dari file `dashboard/index.html` + `dashboard/data.js`.

## Fitur Utama (11 Modul)

| Grup | Modul | Ringkasan |
| :--- | :--- | :--- |
| **Ringkasan** | Ringkasan Eksekutif | KPI utama, status bayar, sorotan otomatis, dan filter semester (`ALL SMT`, `SMT 1`, `SMT 2`, `S.INT`). |
| **Ringkasan** | Wilayah & Lokasi | Perbandingan 15 wilayah, drill-down area & lokasi fokus. |
| **Ringkasan** | Capaian Target | Realisasi terhadap target organik dan daftar unit di luar target. |
| **Analitik** | Tren Harian | Grafik pendaftaran harian kumulatif dan komparasi wilayah. |
| **Analitik** | Proyeksi Target | Estimasi laju pendaftaran dan kebutuhan harian menuju target. |
| **Analitik** | Retensi & Kohort | Analisis siswa daftar ulang (*retained*), aktif kembali (*reactivated*), dan siswa baru. |
| **Analitik** | Sekolah Asal & Paket | Sebaran sekolah asal dan kode kategori (`V` s.d. `Q`). |
| **Analitik** | Sebar Brosur (Sebro) | Monitoring stok diterima, disebar, sisa, petugas, dan rasio brosur/siswa untuk 5 kampanye. |
| **Workspace** | Keuangan & Piutang | Rekap lunas, angsuran, jatuh tempo, dan belum jatuh tempo. |
| **Workspace** | Data Siswa Detail | Pencarian dan filter data siswa per lokasi/status. |
| **Workspace** | Upload & Kualitas Data | Upload 6 CSV, rekonsiliasi lintas sumber, audit nominal, label kode kustom, dan kelola akun. |

Fitur pendukung: pencarian cepat menu (`/` atau `Ctrl+K`), sidebar ringkas (compact rail), tampilan responsif mobile, cetak (`@media print`), dan navigasi URL hash.

## Struktur Proyek

```text
├── dashboard/                  # Frontend SPA (HTML, CSS, JS, grafik, data statis)
├── google-apps-script/         # Backend & template HTML siap tempel ke script.google.com
│   ├── Code.gs                 # Parser Google Sheets + autentikasi + kelola akun
│   └── DEPLOY_GAS.md           # Panduan deploy Google Apps Script
├── src/                        # Modul backend Node.js (db.js, auth.js, csv-etl.js)
├── scripts/
│   ├── build-data.js           # Generate dashboard/data.js dari CSV
│   └── build-gas.js            # Sinkronisasi dashboard/ ke google-apps-script/*.html
├── CLONE_FIKTIF_*.csv          # 7 dataset kloningan fiktif untuk demo & pengujian
├── PRD_DASHBOARD_DASIS_TA_26_27.md
├── DEPLOY_PTERODACTYL.md       # Panduan deploy ke server Node.js/Pterodactyl
├── server.js                   # Entry point server Node.js + SQLite
└── .env.example                # Contoh konfigurasi environment
```

## Cara Menjalankan

### 1. Mode Google Apps Script (Direkomendasikan untuk Google Sheets)
Panduan lengkap ada di [google-apps-script/DEPLOY_GAS.md](google-apps-script/DEPLOY_GAS.md).

Ringkasan:
1. Buat project baru di `https://script.google.com`.
2. Salin isi `Code.gs`, lalu isi `SPREADSHEET_ID` (dan opsional `BROSUR_SPREADSHEET_ID`) di objek `CONFIG`.
3. Buat 4 file HTML persis bernama `Index`, `Styles`, `Charts`, dan `App` dari folder `google-apps-script/`.
4. Klik **Deploy -> New deployment -> Web app**.

Akun default di `Code.gs` (segera ubah di `CONFIG.MASTER_ADMIN` dan `CONFIG.DEFAULT_VIEWER` sebelum produksi):
- Admin Master (`super_admin`): `admin` / `admin123`
- Pengguna baca saja (`nasional`): `viewer` / `viewer123`

### 2. Mode Server Node.js + SQLite
Membutuhkan Node.js `>= 22.5.0` untuk `node:sqlite` (otomatis fallback ke JSON pada Node lebih lama). Panduan Pterodactyl ada di [DEPLOY_PTERODACTYL.md](DEPLOY_PTERODACTYL.md).

```bash
cp .env.example .env
# Edit .env dan ganti seluruh password default sebelum start pertama
npm start
```

Server aktif di `http://0.0.0.0:4173` (atau mengikuti `SERVER_PORT` / `PORT`). Cek status di `/api/health`.

### 3. Sinkronisasi Build
Setelah mengubah file di `dashboard/`:
```bash
# Regenerate dashboard/data.js dari CSV
npm run build-static

# Sinkronkan HTML/CSS/JS ke folder google-apps-script/
node scripts/build-gas.js
```

## Catatan Data & Keamanan
- Seluruh file `CLONE_FIKTIF_*.csv` adalah **data fiktif** untuk demo dan pengujian, bukan data siswa asli.
- Kode kategori `V`–`Q`, `NF`, `K_W`/`K_A`/`K_L`, dan `S.INT` tidak diberi definisi resmi bawaan; Admin Master dapat menambahkan label kustom langsung dari dashboard.
- Jangan commit file `.env`, folder `storage/`, maupun ID Google Spreadsheet asli ke repository publik.
