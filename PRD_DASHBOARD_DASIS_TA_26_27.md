# Product Requirements Document (PRD)
## Dashboard Monitoring Data Siswa (DASIS) — TA 2026/2027

| Atribut | Detail |
| :--- | :--- |
| **Versi Dokumen** | 1.0 (Draft — Berbasis Dataset Kloningan Fiktif) |
| **Tanggal** | 19 Desember 2026 |
| **Wilayah Fokus** | `WILAYAH CENDANA PLUS` (Kode `961`) dari 15 Wilayah Nasional |
| **Periode Data** | Tahun Ajaran (TA) 2026/2027 (pembanding: TA 2025/2026) |
| **Acuan Data** | 6 file CSV kloningan fiktif di `d:\Dashboard Kantor\` |
| **Status** | Siap Review Stakeholder (beberapa definisi kode menunggu konfirmasi di Bagian 12) |

> **Catatan Acuan Data:** Seluruh angka, nama wilayah/area/lokasi, dan contoh skema pada PRD ini mengacu **eksklusif** pada 6 file CSV kloningan fiktif yang tersedia di workspace (`CLONE_FIKTIF_*.csv`). Tidak ada data produksi yang dikutip di dokumen ini.

---

## 1. Ringkasan Eksekutif & Tujuan Produk

### 1.1 Ringkasan
**Dashboard Monitoring DASIS** adalah aplikasi web analitik internal untuk memantau pendaftaran, pertumbuhan, pencapaian target, distribusi kategori siswa, tren harian, serta status pembayaran/piutang siswa secara terpadu dari level **Nasional → Wilayah → Area → Lokasi → Individu Siswa**.

### 1.2 Tujuan Utama
1. **Satu Sumber Kebenaran (Single Source of Truth):** Menggantikan pembacaan manual 6 spreadsheet lebar (hingga 552 kolom) dengan tampilan interaktif yang konsisten dan mudah diaudit.
2. **Pemantauan Kinerja Real-Time:** Memungkinkan manajemen membandingkan capaian TA 26/27 terhadap TA 25/26, akhir semester tahun lalu, dan target TA 26/27 secara instan.
3. **Deteksi Dini Risiko Piutang & Churn:** Menampilkan siswa berstatus angsuran (`AG`), jatuh tempo (`<0`), form saja (`FORM`), dan siswa batal (`SISWA BATAL`) agar tim cabang dapat segera menindaklanjuti.
4. **Kontrol Kualitas Data Otomatis:** Mengidentifikasi anomali input (misalnya inkonsistensi kode lokasi, selisih nominal biaya, nilai `#DIV/0!`/`#N/A`, serta lokasi yang lama tidak mencatat pendaftaran).

---

## 2. Latar Belakang & Masalah yang Diselesaikan

Saat ini pelaporan DASIS tersebar di 6 lembar spreadsheet terpisah dengan tantangan berikut:

| Masalah Saat Ini | Dampak Bisnis | Solusi di Dashboard |
| :--- | :--- | :--- |
| Multi-header kompleks (4–5 baris header) dan tabel sangat lebar (84–552 kolom) | Sulit dibaca di laptop/mobile, rawan salah baca kolom | Normalisasi ETL ke database relasional & visualisasi terstruktur |
| Rekap nasional, wilayah, area, lokasi, dan detail siswa terpisah file | Pimpinan harus berpindah-pindah file untuk melacak akar penurunan | Hierarki drill-down terpadu dalam satu aplikasi |
| Pemantauan jatuh tempo & angsuran tersembunyi di `CEK DASIS perLOK` | Risiko piutang macet terlambat ditindaklanjuti | Modul Piutang & Aging dengan filter status `J TEMPO` |
| Formula spreadsheet rawan error (`#DIV/0!`, `#N/A`, `#REF!`) | Angka laporan membingungkan saat presentasi | Perhitungan KPI di sisi server dengan penanganan pembagi nol eksplisit |
| Format tanggal/angka Indonesia (`.` ribuan, `,` desimal) | Rawan gagal parsing saat impor manual | Parser standar lokal Indonesia + validasi skema saat upload |

---

## 3. Target Pengguna & Hak Akses (RBAC)

| Persona | Cakupan Data | Kebutuhan Utama |
| :--- | :--- | :--- |
| **Direksi / Manajemen Nasional** | Seluruh 15 Wilayah (`42` Area, `166` Lokasi) | Ringkasan eksekutif, ranking wilayah, tren harian kumulatif, pertumbuhan YoY |
| **Kepala Wilayah** (mis. `CENDANA PLUS`) | 1 Wilayah penuh beserta Area, Lokasi, & unit mitra di dalamnya | Perbandingan antar area, pencapaian target, lokasi stagnan (`SELISIH HARI`), total tagihan |
| **Kepala Area / Manajer Cabang** | 1 Area atau beberapa Lokasi | Daftar siswa angsuran jatuh tempo, tren pendaftaran mingguan, siswa batal, performa per kode `V`–`Q` |
| **Admin / Keuangan Cabang** | 1 Lokasi (atau terbatas per wilayah) | Rekonsiliasi `Biaya Formulir`, `Biaya Paket`, `Diskon`, `JML BAYAR`, `TAGIHANNYA`, unggah CSV |
| **Super Admin / Data Ops** | Seluruh sistem | Manajemen pengguna, mapping kode wilayah/lokasi, upload/validasi batch CSV, log audit ETL |

> Catatan: Hak akses berbasis data (*Row-Level Security*) wajib membatasi akses **nama siswa** dan detail keuangan (PII) hanya untuk pengguna yang berwenang.

---

## 4. Ruang Lingkup Produk

### 4.1 Termasuk (In-Scope — MVP & Fase 2)
- Impor & normalisasi otomatis 6 tipe file CSV dengan validasi skema dan log error.
- Filter global: **Tahun Ajaran**, **Semester** (`ALL`, `1`, `2`, dan opsi placeholder `S.INT`), **Wilayah**, **Area**, **Lokasi**, **Kode Kategori (`V`–`Q`)**, dan **Rentang Tanggal**.
- 6 modul visualisasi/laporan utama (dijelaskan di Bagian 6).
- Ekspor ringkasan & tabel terfilter ke CSV/XLSX (dengan mask PII opsional).
- Pencatatan kualitas data & rekonsiliasi lintas file.

### 4.2 Tidak Termasuk (Out-of-Scope — Rilis Awal)
- Integrasi langsung (*two-way sync*) ke sistem transaksi/ERP pendaftaran untuk mengubah pembayaran atau status siswa.
- Payment gateway / penagihan otomatis via WhatsApp atau email (bisa dipertimbangkan pada fase lanjutan).
- Modul akuntansi umum (laba rugi, penggajian, biaya operasional cabang).
- Prediksi berbasis ML sebelum histori minimal 2–3 tahun ajaran bersih tersedia.

---

## 5. Arsitektur Sumber Data & Pemetaan File CSV

### 5.1 Daftar Sumber Data

| # | Nama File CSV (Fiktif) | Dimensi | Granularitas | Cakupan Utama |
| :-: | :--- | :---: | :--- | :--- |
| 1 | `CLONE_FIKTIF_WIL_CENDANA_PLUS_DASIS_TA_26_27.csv` | 54 × 84 | Rekap Nasional (15 Wilayah), Area `CENDANA PLUS` (3 Area), & 10 Lokasi + 2 SMAIT | Ringkasan **ALL SMT** TA 26/27 vs TA 25/26, target, status pembayaran, dan 16 kode `V`–`Q` |
| 2 | `CLONE_FIKTIF_SMT_1_2627.csv` | 488 × 103 | Seluruh Nasional → Wilayah → Area → Lokasi | Rekap **Semester 1** lengkap + blok pembanding `AKHIR SEMESTER 1` TA 25/26 |
| 3 | `CLONE_FIKTIF_SMT_2_2627.csv` | 488 × 103 | Seluruh Nasional → Wilayah → Area → Lokasi | Rekap **Semester 2** lengkap + blok pembanding `AKHIR SEMESTER 1` TA 25/26 |
| 4 | `CLONE_FIKTIF_Capaian_Target.csv` | 377 × 12 | Nasional → Wilayah → Area → Lokasi (**organik saja**) | Target All, Realisasi All, `% Capaian`, serta metrik `12/PPLS` (tumbuh 100% dari tahun lalu) |
| 5 | `CLONE_FIKTIF_PERHARI_ALL_2627.csv` | 60 × 552 | Wilayah, Area, Lokasi × 546 hari (`25/01/2026`–`24/07/2027`) | Jumlah pendaftar harian dan akumulasi `REKAP/HARI -->>` |
| 6 | `CLONE_FIKTIF_CEK_DASIS_perLOK.csv` | 1.587 × 19 | **1.585 baris siswa** (`WILAYAH CENDANA PLUS`) | Transaksi individual: `NOMOR NF`, nama siswa, sekolah, paket, biaya, diskon, bayar, tagihan, tipe bayar, batal, jatuh tempo |

### 5.2 Model Data Relasional (Target Database)

```mermaid
erDiagram
    WILAYAH ||--o{ AREA : memiliki
    AREA ||--o{ LOKASI : menaungi
    WILAYAH {
        string kode_wilayah PK "K_W (mis. 961)"
        string nama_wilayah
        int jumlah_area
    }
    AREA {
        string kode_area PK "K_A (mis. 962)"
        string kode_wilayah FK
        string nama_area
    }
    LOKASI {
        string kode_lokasi PK "K_L (mis. 801)"
        string kode_area FK
        string nama_lokasi
        boolean is_organik
        boolean is_unit_mitra
    }
    REKAP_DASIS_PERIODIK {
        date tgl_snapshot
        string tahun_ajaran
        string semester "ALL | 1 | 2 | S.INT"
        string level "WILAYAH | AREA | LOKASI"
        string kode_entitas
        int dasis_ta_ini
        int dasis_ta_lalu
        int target
        int batal
        int form_saja
        int angs
        int j_tempo
        int lunas
    }
    DISTRIBUSI_KODE_SISWA {
        string rekap_id FK
        string kode_huruf "V,H,E,F,G,P,B,C,D,K,A,S,U,T,R,Q"
        int jumlah_ta_ini
        int jumlah_ta_lalu
        int jumlah_akhir_smt_lalu
    }
    TRANSAKSI_HARIAN {
        date tanggal
        string kode_entitas
        string level
        int jumlah_daftar_harian
    }
    SISWA_TRANSAKSI {
        string nomor_nf PK
        date tanggal_daftar
        string kode_lokasi FK
        string id_paket
        string semester
        string nama_siswa
        string kls_nf
        string nama_sekolah
        bigint biaya_formulir
        bigint biaya_paket
        bigint biaya_diskon
        bigint jml_biaya
        bigint jml_bayar
        bigint tagihan
        string type_bayar "LN | AG | FR"
        boolean is_batal
        date terakhir_bayar
        int selisih_jatuh_tempo
    }
    LOKASI ||--o{ TRANSAKSI_HARIAN : mencatat
    LOKASI ||--o{ SISWA_TRANSAKSI : memiliki
    REKAP_DASIS_PERIODIK ||--o{ DISTRIBUSI_KODE_SISWA : dirinci
```

### 5.3 Cuplikan Angka Kunci Dataset Fiktif (Snapshot `19/12/2026`)
- **ALL SMT (`CLONE_FIKTIF_WIL_CENDANA_PLUS_DASIS_TA_26_27.csv`):**
  - Total Nasional: **28.148** siswa (`LN+AG`) vs **21.640** TA 25/26 (`+6.508` / `+30,1%`), akhir TA 25/26 **24.756** (`+3.392` / `+13,7%`).
  - Target Nasional: **36.920**, selisih **-8.772**, pencapaian **76,2%**.
  - Rataan nasional: **169,57** siswa/lokasi (`42` area, `166` lokasi).
  - Status: Lunas **21.530** (`76,5%`), Angsuran **6.618** (`23,5%` — terdiri dari Jatuh Tempo **2.056** / `31,1%` dan Belum JT **4.562** / `68,9%`), Form Saja **66**, Batal **817** (`2,9%`).
  - **Wilayah Fokus `CENDANA PLUS` (`961`):** **1.558** siswa vs **1.160** (`+34,3%`), target **2.050** (`76,0%`), 10 lokasi (`Area Cendana 1`: 582, `Area Cendana 2`: 375, `Area Cendana 3`: 537) + unit `SMAIT HARAPAN CENDANA` (`782`, 64 siswa). Catatan: `SMAIT TUNAS HARAPAN` (`784`, 95 siswa) tercantum di baris 54 terpisah di luar total baris 52.
- **SMT 1 (`CLONE_FIKTIF_SMT_1_2627.csv`):** Total **26.187** siswa TA 26/27 vs **20.546** TA 25/26 (`+27,5%`), target **36.543** (`71,7%`), batal **551**, angsuran **5.664**, jatuh tempo **2.037**.
- **SMT 2 (`CLONE_FIKTIF_SMT_2_2627.csv`):** Total **1.106** siswa TA 26/27 vs **642** TA 25/26 (`+72,3%`), target **36.614** (`3,0%`), batal **0**, angsuran **320**, jatuh tempo **123**.
- **Capaian Target (`CLONE_FIKTIF_Capaian_Target.csv`):** Lokasi organik saja — Total **26.533** dari target **36.461** (`72,77%`), `12/PPLS` realisasi TA 26/27 **6.441** vs TA 25/26 **6.268** (`#N/A` pada target `12/PPLS` salah satu wilayah mengakibatkan total `%` tampil `0,00%`).
- **Tren Harian (`CLONE_FIKTIF_PERHARI_ALL_2627.csv`):** Periode `25/01/2026`–`24/07/2027` (`546` kolom tanggal), data aktif terakhir `18/12/2026` (`24` pendaftar), kumulatif **27.879**, puncak harian **1.230** (`11/04/2026`).
- **Detail Siswa `CENDANA PLUS` (`CLONE_FIKTIF_CEK_DASIS_perLOK.csv`):** **1.585** baris (`27/01/2026`–`17/12/2026`), terdiri dari **1.544** aktif (`LN`: 1.140, `AG`: 404, `FR`: 0) dan **41** batal (`LN`: 10, `AG`: 26, `FR`: 5). Total nilai biaya **Rp 11.714.786.600**, bayar **Rp 10.009.754.100**, tagihan **Rp 1.705.032.500**.

---

## 6. Struktur Navigasi, Halaman & Fitur Utama

```mermaid
flowchart LR
    A[Login & RBAC] --> B[1. Ringkasan Eksekutif]
    A --> C[2. Performa Wilayah / Area / Lokasi]
    A --> D[3. Capaian Target & 12/PPLS]
    A --> E[4. Tren Pendaftaran Harian]
    A --> F[5. Keuangan, Angsuran & Piutang]
    A --> G[6. Data Siswa Detail]
    A --> H[7. Admin: Upload CSV & Data Quality]
    B --> C
    C --> G
    F --> G
```

### 6.1 Halaman 1: Ringkasan Eksekutif Nasional
- **Kartu KPI (6 kartu):** Total DASIS (`LN+AG`), Pertumbuhan YoY (`F - G` & `%`), Selisih terhadap Akhir TA Lalu (`F - J` & `%`), `% Pencapaian Target`, `% Lunas` vs `% Angsuran`, Siswa Batal (`jml` & `%`).
- **Toggle Semester:** `ALL`, `Semester 1`, `Semester 2`, `S.INT` (nonaktif/label "Data belum tersedia" bila belum ada file sumber).
- **Grafik:**
  - Horizontal bar chart ranking 15 wilayah berdasarkan `% Pencapaian Target` (tertinggi di dataset fiktif: `WILAYAH SENTRA BARAT 2` `89,8%`; terendah: `WILAYAH JAWA TIMUR TENGAH` `52,1%`).
  - Stacked bar / donut komposisi status pembayaran (`Lunas`, `Angs Belum JT`, `Angs Jatuh Tempo`, `Form Saja`).
  - Bar chart perbandingan TA 26/27 vs TA 25/26 per kode kategori (`V`–`Q`).
- **Alert Panel:** Wilayah/lokasi dengan `SELISIH HARI >= 7` (tidak ada pendaftaran baru dalam ≥ 7 hari) dan persentase `J TEMPO` tinggi.

### 6.2 Halaman 2: Performa Wilayah → Area → Lokasi (Drill-Down)
- Tabel hierarki dapat di-expand: **Wilayah → Area → Lokasi & Unit Mitra**.
- Kolom utama: Kode (`K_W`/`K_A`/`K_L`), Nama, Jumlah Lokasi, Rataan/Lokasi, TA 26/27, TA 25/26, Selisih, `% Tumbuh`, Target, `% Capaian`, `Tgl Akhir Daftar`, `Selisih Hari`, `Batal (%)`, `Form Saja`, `Angs (%)`, `J Tempo (%)`, `Lunas (%)`.
- **Heatmap / Badge** pada kolom `% Capaian`: Hijau (≥ 85%), Kuning (70–84,9%), Merah (< 70%).
- Klik salah satu lokasi di wilayah fokus (`CENDANA PLUS`) langsung membuka detail siswa di Halaman 6.

### 6.3 Halaman 3: Capaian Target Organik & `12/PPLS`
- Sumber utama: `Capaian_Target.csv`.
- **Pemisahan Jelas:** Menampilkan label eksplisit **"Khusus Lokasi Organik (tanpa unit kerjasama/mitra)"** agar pengguna tidak bingung mengapa totalnya (`26.533`) berbeda dengan `ALL SMT` (`28.148`).
- Dua blok berdampingan:
  1. **Target & Realisasi All** TA 26/27 (`% Capaian`).
  2. **Segmen `12/PPLS`**: Realisasi TA 25/26, Target tumbuh 100%, Realisasi TA 26/27, `% Capaian`.
- Penanganan `#N/A`: Baris dengan target `#N/A` ditampilkan sebagai `N/A` (abu-abu), dan agregat total dihitung hanya dari baris valid dengan keterangan jumlah baris yang dikecualikan.

### 6.4 Halaman 4: Tren Pendaftaran Harian
- Sumber utama: `PERHARI_ALL_2627.csv`.
- Line/Area chart **kumulatif** (`REKAP/HARI -->>`) dan bar chart **harian** berdampingan atau toggle.
- Filter rentang tanggal cepat: `7 Hari`, `30 Hari`, `90 Hari`, `Sejak Awal TA`, `Kustom`.
- Multi-select perbandingan hingga 5 wilayah/area/lokasi dalam satu grafik.
- Anotasi otomatis titik puncak harian (mis. `11/04/2026`: `1.230` pendaftar di data fiktif).

### 6.5 Halaman 5: Keuangan, Angsuran & Piutang
- Sumber utama: `CEK_DASIS_perLOK.csv` (tersedia untuk `WILAYAH CENDANA PLUS`; tampilkan empty state informatif jika wilayah lain belum mengunggah detail per siswa).
- Kartu ringkasan finansial: **Total Biaya (`JML BIAYA`)**, **Total Diskon**, **Total Terbayar (`JML BAYAR`)**, **Sisa Tagihan (`TAGIHANNYA`)**, **Collection Rate (`Bayar / Biaya`)**.
- Distribusi tipe pembayaran: `LN` (Lunas), `AG` (Angsuran), `FR` (Formulir), terpisah antara **Aktif** dan **Batal**.
- Aging/Status Jatuh Tempo berdasarkan kolom `<0 = "JATUH TEMPO"`:
  - Overdue (`< 0`): `205` baris pada dataset fiktif.
  - Belum Jatuh Tempo (`>= 0`): `225` baris.
  - Kosong / sudah lunas: `1.155` baris.
- Filter prioritas tagihan berdasarkan nominal terbesar & hari keterlambatan terlama.

### 6.6 Halaman 6: Data Siswa Detail (Tabel & Pencarian)
- Tabel dengan server-side pagination (25/50/100 baris), pencarian (`NOMOR NF`, nama siswa, nama sekolah, `ID PAKET`), serta multi-filter (`LOK`, `SMTR`, `KLS NF`, `TYPE BAYAR`, `SISWA BATAL`, status jatuh tempo).
- Tombol **Ekspor CSV/XLSX** (mengikuti filter aktif; opsi menyembunyikan nama siswa untuk kebutuhan presentasi).
- Detail drawer saat baris diklik: rincian komponen biaya (`Biaya Formulir` + `Biaya Paket` - `Biaya Diskon` = `JML BIAYA`, `JML BAYAR`, `TAGIHANNYA`), riwayat tanggal daftar & terakhir bayar.

### 6.7 Halaman 7: Admin — Upload CSV & Kualitas Data
- Antarmuka drag-and-drop untuk mengunggah salah satu dari 6 tipe CSV.
- Preview & validasi sebelum commit: deteksi jumlah kolom, encoding UTF-8/BOM, duplikasi `NOMOR NF`, selisih hitung otomatis, error spreadsheet (`#N/A`, `#DIV/0!`, `#REF!`).
- **Panel Rekonsiliasi Lintas File:** Menampilkan perbandingan total antar file yang terunggah beserta selisihnya.
- Riwayat upload (nama file, waktu, pengunggah, jumlah baris valid/ditolak).

---

## 7. Definisi Metrik, KPI & Rumus Bisnis

| Metrik | Rumus / Logika | Aturan Edge Case |
| :--- | :--- | :--- |
| **DASIS (`LN+AG`)** | Jumlah siswa berstatus **Lunas (`LN`)** + **Angsuran (`AG`)**, tidak termasuk `FORM SAJA` dan `SISWA BATAL` | Selalu sama dengan `JUMLAH` kode `V`–`Q` |
| **LN + AG + FORM** | `DASIS (LN+AG) + FORM SAJA` | — |
| **Rataan / Lokasi** | `DASIS TA 26/27 / JML LOK NF` | Jika `JML LOK NF = 0`, tampilkan `N/A` (jangan `#DIV/0!`) |
| **Selisih YoY (`F - G`)** | `DASIS TA 26/27 - DASIS TA 25/26` | — |
| **`%` Pertumbuhan YoY** | `(F - G) / G × 100%` | Jika `G = 0` dan `F > 0`, tampilkan `Baru` / `100%+` (hindari `8900,0%` seperti anomali baris SMAIT di CSV sumber) |
| **Selisih Akhir SMT (`F - J`)** | `DASIS TA 26/27 - Akhir SMT TA 25/26` | — |
| **`%` Pencapaian Target** | `DASIS TA 26/27 / TARGET TA 26/27 × 100%` | Jika `TARGET = 0` atau kosong, tampilkan `—` (`N/A`), bukan `0,0%` |
| **`%` Siswa Batal** | `SISWA BATAL / DASIS TA 26/27 × 100%` | Konfirmasi dengan stakeholder apakah pembagi seharusnya `DASIS + BATAL` |
| **`%` Angsuran / `%` Lunas** | `ANGS / DASIS × 100%` dan `LUNAS / DASIS × 100%` | `LUNAS + ANGS = DASIS` |
| **`%` Jatuh Tempo (dari Angs)** | `J TEMPO / ANGS × 100%` | `J TEMPO + BLM JT = ANGS` |
| **Selisih Hari** | `Tgl Snapshot - Tgl Akhir Daftar` (dalam hari kalender) | Hari yang sama = `0` |
| **Jumlah Biaya (per siswa)** | `Biaya Formulir + Biaya Paket - Biaya Diskon` | Flag error jika berbeda dari nilai kolom `JML BIAYA` |
| **Tagihan (per siswa)** | `JML BIAYA - JML BAYAR` | `max(0, ...)` atau tandai sebagai *lebih bayar* jika negatif |
| **Collection Rate** | `Σ JML BAYAR / Σ JML BIAYA × 100%` | Hitung terpisah untuk siswa aktif saja |

**Standar Format Tampilan:**
- Pemisah ribuan: titik (`.`), desimal: koma (`,`), contoh `28.148`, `169,57`, `76,2%`.
- Mata uang: `Rp` dengan spasi dan tanpa desimal, contoh `Rp 11.714.786.600`.
- Tanggal UI: `DD/MM/YYYY` (atau `19 Des 2026` di label grafik); penyimpanan internal ISO `YYYY-MM-DD`.

---

## 8. Rincian Distribusi per Kode Kategori Siswa (`V`–`Q`)

Seluruh angka di bawah ini diambil langsung dari baris **`JUMLAH`** pada `CLONE_FIKTIF_WIL_CENDANA_PLUS_DASIS_TA_26_27.csv` (ALL SMT, status `LN+AG`).

> **Catatan:** Arti resmi dari masing-masing huruf kode belum tersedia di dalam file CSV (tercatat sebagai pertanyaan terbuka di Bagian 12). Di dalam dataset fiktif, kode **`U`** merupakan kategori terbesar dan terisi besar baik di wilayah reguler (mis. **`281`** di `WILAYAH NUSANTARA UTARA`) maupun di kedua unit SMAIT (`64` di `SMAIT HARAPAN CENDANA` dan `95` di `SMAIT TUNAS HARAPAN`), sehingga belum dapat diasumsikan khusus untuk jenjang SMA.

| Kode | Arti Resmi | TA 26/27 | TA 25/26 | Selisih | `%` Pertumbuhan | Porsi TA 26/27 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `V` | *Menunggu konfirmasi* | 274 | 222 | +52 | `23,4%` | `1,0%` |
| `H` | *Menunggu konfirmasi* | 642 | 520 | +122 | `23,5%` | `2,3%` |
| `E` | *Menunggu konfirmasi* | 2.475 | 1.770 | +705 | `39,8%` | `8,8%` |
| `F` | *Menunggu konfirmasi* | 1.139 | 883 | +256 | `29,0%` | `4,0%` |
| `G` | *Menunggu konfirmasi* | 1.901 | 1.415 | +486 | `34,3%` | `6,8%` |
| `P` | *Menunggu konfirmasi* | 4.800 | 3.564 | +1.236 | `34,7%` | `17,1%` |
| `B` | *Menunggu konfirmasi* | 3.317 | 2.645 | +672 | `25,4%` | `11,8%` |
| `C` | *Menunggu konfirmasi* | 0 | 0 | 0 | `0,0%` | `0,0%` |
| `D` | *Menunggu konfirmasi* | 5.842 | 4.472 | +1.370 | `30,6%` | `20,8%` |
| `K` | *Menunggu konfirmasi* | 0 | 0 | 0 | `0,0%` | `0,0%` |
| `A` | *Menunggu konfirmasi* | 0 | 0 | 0 | `0,0%` | `0,0%` |
| `S` | *Menunggu konfirmasi* | 0 | 0 | 0 | `0,0%` | `0,0%` |
| `U` | *Menunggu konfirmasi* | 6.929 | 5.277 | +1.652 | `31,3%` | `24,6%` |
| `T` | *Menunggu konfirmasi* | 0 | 0 | 0 | `0,0%` | `0,0%` |
| `R` | *Menunggu konfirmasi* | 829 | 872 | -43 | `-4,9%` | `2,9%` |
| `Q` | *Menunggu konfirmasi* | 0 | 0 | 0 | `0,0%` | `0,0%` |
| **JUMLAH** | — | **28.148** | **21.640** | **+6.508** | **`30,1%`** | **`100,0%`** |

*Ketentuan UI:* Dashboard wajib menyimpan label kode melalui tabel master (`master_kode_siswa`) agar begitu daftar resmi diterima, admin cukup memperbarui master tanpa mengubah kode aplikasi. Kode yang selalu `0` (`C, K, A, S, T, Q`) dapat disembunyikan melalui toggle **"Sembunyikan kode kosong (0)"** secara default di grafik.

---

## 9. Persyaratan Fungsional (Functional Requirements)

| ID | Kebutuhan Fungsional | Prioritas | Kriteria Penerimaan |
| :--- | :--- | :---: | :--- |
| `FR-01` | Impor & parsing 6 jenis CSV (UTF-8/BOM, delimiter `,`, format angka/tanggal Indonesia) | P0 | Sistem berhasil mengimpor semua 6 file sampel tanpa crash; multi-header dipetakan akurat |
| `FR-02` | Normalisasi tabel lebar `PERHARI ALL` (546 kolom tanggal) menjadi baris `tanggal × entitas` | P0 | Total harian & akumulasi `REKAP/HARI` cocok 100% dengan baris sumber |
| `FR-03` | Filter global konsisten (TA, Semester, Wilayah, Area, Lokasi, Kode `V`–`Q`, Rentang Tanggal) | P0 | Perubahan filter memperbarui semua kartu KPI, grafik, dan tabel pada halaman aktif dalam ≤ 2 detik |
| `FR-04` | Ringkasan Eksekutif Nasional & Ranking 15 Wilayah | P0 | Menampilkan 6 kartu KPI, ranking target, komposisi status pembayaran, dan grafik per kode |
| `FR-05` | Tabel hierarki drill-down Wilayah → Area → Lokasi dengan badge status target | P0 | Expand/collapse berjalan mulus; klik lokasi memicu filter detail |
| `FR-06` | Halaman Capaian Target Organik & `12/PPLS` dengan penanganan `#N/A` & `#DIV/0!` | P0 | Tidak ada error formula mentah (`#DIV/0!`, `#N/A`, `#REF!`) muncul di UI |
| `FR-07` | Grafik tren harian & kumulatif dengan perbandingan multi-entitas | P1 | Mendukung perbandingan min. 5 entitas sekaligus + highlight puncak harian |
| `FR-08` | Modul Keuangan & Piutang dari `CEK DASIS perLOK` (termasuk status jatuh tempo `<0`) | P0 | Memisahkan siswa aktif vs batal; total biaya, bayar, dan tagihan cocok dengan baris sumber |
| `FR-09` | Tabel detail siswa dengan pencarian, filter multi-kolom, pagination, & drawer detail | P1 | Pencarian 1.585+ baris responsif; mendukung mask PII saat ekspor |
| `FR-10` | RBAC & Row-Level Security (Nasional / Wilayah / Area / Lokasi) | P0 | Akun Kepala Wilayah tidak dapat melihat detail siswa wilayah lain |
| `FR-11` | Ekspor data terfilter ke CSV & XLSX | P1 | File ekspor mempertahankan format Indonesia dan header bersih 1 baris |
| `FR-12` | Panel Rekonsiliasi & Validasi Kualitas Data saat upload | P1 | Menampilkan peringatan otomatis jika total lintas file berbeda atau ada mismatch nama/kode lokasi |

---

## 10. Persyaratan Non-Fungsional (NFR)

- **Performa:** Waktu muat awal halaman ≤ 3 detik pada koneksi kantor standar; respons filter/sortir ≤ 2 detik (untuk skala hingga 100.000 baris transaksi siswa).
- **Keamanan & Privasi Data (UU PDP):**
  - Autentikasi wajib (SSO atau email + password ter-hash + opsi MFA untuk Admin/Keuangan).
  - Data pribadi siswa (`NOMOR NF`, `NAMA SISWA NF`, `NAMA SEKOLAH`, nominal pembayaran) hanya dapat diakses role berwenang; wajib melalui HTTPS/TLS dan enkripsi at-rest.
  - Audit log untuk aktivitas login, upload CSV, perubahan master kode, dan ekspor data siswa.
- **Akurasi & Auditabilitas:** Setiap KPI memiliki tooltip rumus; setiap snapshot data menyimpan metadata waktu upload, nama file sumber, dan pengunggah.
- **Responsivitas & Aksesibilitas:** Mendukung desktop (1280px–1920px) sebagai prioritas utama dan tablet/mobile (375px+) untuk ringkasan eksekutif; rasio kontras warna WCAG AA.
- **Ketersediaan & Backup:** Target uptime 99,5% pada jam kerja (`07.00–21.00 WIB`); backup database otomatis harian dengan retensi min. 30 hari.

---

## 11. Kualitas Data, Anomali & Strategi Integrasi ETL

Dari audit terhadap 6 file CSV fiktif di workspace, ditemukan sejumlah kondisi yang **wajib** ditangani oleh pipeline ETL:

| # | Temuan pada Dataset Fiktif | Dampak | Strategi Penanganan ETL |
| :-: | :--- | :--- | :--- |
| 1 | **Inkonsistensi angka lintas file** (`ALL SMT`: `28.148`; `SMT 1 + SMT 2`: `26.187 + 1.106 = 27.293`; `PERHARI`: `27.879`; `Capaian Target`: `26.533`) | Angka bisa tampak bertentangan antar halaman | Pada dataset fiktif memang diacak independen per file. Untuk **data produksi**, sistem harus menampilkan banner peringatan jika `\|ALL SMT - (SMT 1 + SMT 2)\| > 0` atau jika `PERHARI` ≠ `ALL SMT` (setelah mengecualikan lokasi kerjasama bila perlu). |
| 2 | **Mismatch nama entitas kode `784`** (`ALL SMT` baris 54: `SMAIT TUNAS HARAPAN`; `CEK DASIS perLOK` `KL=784`: `CABANG HARMONI 1`, 89 siswa) | Gagal join jika mencocokkan berdasarkan nama teks | **Wajib gunakan kode unik (`K_W`, `K_A`, `K_L` / `KL`) sebagai primary key relasi**, bukan nama string. Beri alert jika satu kode memiliki dua nama berbeda antar file. |
| 3 | **Selisih hitung nominal di `CEK DASIS perLOK`** (`ΣFormulir + ΣPaket - ΣDiskon` = `Rp 11.714.586.600` vs `ΣJML BIAYA` = `Rp 11.714.786.600`, selisih `Rp 200.000`) | Ketidakcocokan audit keuangan | Tandai baris yang memiliki `Formulir + Paket - Diskon ≠ JML BIAYA` ke laporan anomali ETL. |
| 4 | **Error formula spreadsheet mentah** (`#DIV/0!` pada unit tanpa jumlah lokasi, `#N/A` pada target `12/PPLS` wilayah ke-15, `#REF!` pada baris bantu `PERHARI`) | Merusak parsing numerik & agregat | Konversi error formula menjadi `NULL`, hitung ulang metrik turunan di server, tampilkan `N/A` di UI. |
| 5 | **Beda struktur header baris 1–5** dan kolom duplikat nama (`AREA` / `WILAYAH` muncul 2× di `SMT 1`/`SMT 2`, serta baris `JUMLAH` di kolom berbeda) | Rawan salah mapping kolom | Definisikan parser berbasis profil skema eksplisit per jenis file (validasi tanda tangan header sebelum impor). |
| 6 | **Baris unit mitra di luar `TOTAL`** (`SMAIT TUNAS HARAPAN` di baris 54 `ALL SMT`, tidak masuk baris 52 `WILAYAH CENDANA PLUS`) | Total wilayah bisa berbeda tergantung definisi | Beri flag `is_unit_mitra` & `include_in_wilayah_total` di tabel master lokasi, dan sediakan filter inklusi unit mitra. |
| 7 | **Ringkasan baris 1 `CEK DASIS perLOK` mengecualikan siswa batal** (`LN=1.140, AG=404, FR=0, BATAL=41` dari total `1.585`, sedangkan raw count termasuk batal: `LN=1.150, AG=430, FR=5`) | Bisa salah hitung jumlah aktif vs batal | Standarkan aturan: secara default filter `is_batal = false` untuk KPI aktif, dan sediakan toggle **"Tampilkan siswa batal"**. |
| 8 | **Leading/trailing whitespace pada nama wilayah** (mis. `" WILAYAH NUSANTARA UTARA"`) | Duplikasi grup saat `GROUP BY` | Wajib lakukan `.trim()` dan normalisasi spasi ganda saat ETL. |

---

## 12. Pertanyaan Terbuka (Open Questions) & Asumsi

### 12.1 Pertanyaan Terbuka (Menunggu Konfirmasi Pemilik Data)
1. **Arti resmi tiap huruf kode kategori siswa** (`V, H, E, F, G, P, B, C, D, K, A, S, U, T, R, Q`) — termasuk konfirmasi apakah kode `C, K, A, S, T, Q` memang sudah tidak digunakan atau dicadangkan untuk program mendatang.
2. **Kepanjangan resmi istilah `NF`** (yang muncul pada `LOKASI NF`, `NOMOR NF`, `KLS NF`, `JML LOK NF`).
3. **Definisi & format resmi kode wilayah/area/lokasi (`K_W`, `K_A`, `K_L` / `KL`)** — termasuk aturan penomoran unit mitra / SMAIT seperti `782` dan `784`.
4. **Arti dan cakupan semester `S.INT`** (tercantum pada baris 2 `ALL SMT` bersama semester `1` dan `2`, namun belum memiliki file CSV terpisah seperti `SMT 1` dan `SMT 2`).
5. **Arti istilah bisnis `12/PPLS`** pada file `Capaian Target.csv` beserta alasan target `tumbuh 100%` bernilai `#N/A` pada wilayah urutan ke-15.
6. **Aturan resmi inklusi unit mitra / SMAIT** ke dalam total wilayah (terutama `KL=784` yang berada di luar baris total `52` pada `ALL SMT`).
7. **Ketersediaan data `CEK DASIS perLOK` untuk 14 wilayah lainnya** (saat ini baru tersedia untuk `WILAYAH CENDANA PLUS`) serta jadwal sinkronisasi data harian (otomatis via Google Sheets API atau upload CSV manual).
8. **Pembagi resmi `% SISWA BATAL`:** `BATAL / DASIS (LN+AG)` atau `BATAL / (DASIS + BATAL)`.

### 12.2 Asumsi Awal
- Data produksi asli akan menggunakan struktur kolom yang identik dengan 6 file CSV kloningan.
- Snapshot data diperbarui minimal **1× per hari kerja** (terlihat dari label `Update: 16.19 WIB`).
- Jika sumber produksi berasal dari Google Sheets (terindikasi dari placeholder `DUMMY_SHEET_ID_FIKTIF_2026_2027`), integrasi otomatis via API dapat menggantikan upload CSV manual pada Fase 2.

---

## 13. Rencana Rilis (Roadmap) & Metrik Keberhasilan

### 13.1 Fase Rilis
| Fase | Target | Cakupan Utama |
| :--- | :--- | :--- |
| **MVP (Fase 1)** | Minggu 1–4 | Auth + RBAC dasar, upload & ETL 6 CSV + validasi, Halaman Ringkasan Eksekutif, Drill-Down Wilayah/Area/Lokasi, Capaian Target Organik, Monitoring Piutang (`CEK DASIS perLOK`) |
| **Fase 2** | Minggu 5–8 | Tren Harian interaktif multi-entitas, Tabel Detail Siswa + Mask PII + Ekspor XLSX, Panel Rekonsiliasi Lintas File, Master Kode `V`–`Q` yang dapat diedit Admin, integrasi otomatis sumber data (Google Sheets/API bila disetujui) |
| **Fase 3** | Minggu 9+ | Notifikasi jatuh tempo/lokasi stagnan otomatis, dukungan penuh `S.INT`, analisis kohort retensi antar tahun ajaran (`TA 25/26 → TA 26/27`) |

### 13.2 Metrik Keberhasilan Produk (Success Metrics)
- **Adopsi:** ≥ 80% Kepala Wilayah & Kepala Area aktif mengakses dashboard minimal 3× per minggu dalam 30 hari pertama pasca-rilis.
- **Efisiensi Pelaporan:** Waktu penyusunan laporan mingguan berkurang ≥ 70% dibanding kompilasi manual spreadsheet.
- **Kualitas Data:** 0 error formula (`#DIV/0!`, `#N/A`, `#REF!`) di tampilan eksekutif dan 100% anomali lintas file terdeteksi otomatis di panel kualitas data.
- **Dampak Bisnis:** Penurunan rasio angsuran jatuh tempo (`J TEMPO / ANGS`) dari baseline saat ini (`31,1%` nasional di dataset fiktif) setelah 1 kuartal penggunaan aktif.
