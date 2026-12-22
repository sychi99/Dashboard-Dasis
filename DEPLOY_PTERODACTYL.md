# Panduan Deploy ke Server Pterodactyl (`golden-wave`)

Paket ini sudah siap jalan **tanpa `npm install`** (nol dependensi eksternal) menggunakan **Node.js + SQLite bawaan (`node:sqlite`)** dan autentikasi berbasis sesi + RBAC.

## 1. File yang Diunggah ke Server
Unggah folder/file berikut ke direktori root container di menu **Files** (atau SFTP):
- `server.js`
- `package.json`
- `.env` (salin dari `.env.example`, lalu ganti password default!)
- `src/` (`db.js`, `auth.js`, `csv-etl.js`)
- `dashboard/` (`index.html`, `styles.css`, `charts.js`, `app.js`)
- *(Opsional untuk seed awal)* 6 file `CLONE_FIKTIF_*.csv` (atau langsung unggah CSV asli lewat menu **Upload & Kualitas Data** setelah login sebagai `admin`).

> Folder `storage/` (`storage/dasis.db` dan `storage/uploads/`) akan dibuat otomatis saat server pertama kali dijalankan.

## 2. Pengaturan di Panel Pterodactyl
1. **Startup -> Docker Image:** Pilih **Node.js 22** (atau **Node.js 24**, mis. `ghcr.io/parkervcp/yolks:nodejs_22`) agar **SQLite native (`node:sqlite`)** aktif otomatis. *(Jika container memakai Node 18/20, server tetap jalan dengan mode fallback JSON di `storage/dasis-fallback.json`.)*
2. **Startup Command / Main File:**
   - Main file: `server.js` (atau startup command: `node server.js`).
3. **Port:**
   - `server.js` otomatis membaca `process.env.SERVER_PORT` dari Pterodactyl (mis. `27497`) dan bind ke `0.0.0.0`.
4. **Start Server** -> cek log console:
   ```
   [AUTH] Akun default dibuat: admin (super_admin), direksi (nasional), wilayah961 (kepala_wilayah).
   [ETL] 6 dataset awal dimuat ke database (sqlite).
   DASIS Server (sqlite) listening on http://0.0.0.0:27497
   ```
5. Cek health endpoint: `http://185.181.63.86:27497/api/health` -> harus mengembalikan `{"ok":true,"db":"sqlite",...}`.

## 3. Akun Default & RBAC
Ubah password di `.env` sebelum start pertama kali (atau hapus `storage/dasis.db` jika ingin reset ulang user default):

| Username | Role | Akses | Password Default (`.env.example`) |
| :--- | :--- | :--- | :--- |
| `admin` | `super_admin` | Semua 15 wilayah, upload 6 tipe CSV permanen, edit master label `V`-`Q`, audit log | `AdminDasis2026!` |
| `direksi` | `nasional` | Semua 15 wilayah (baca saja, tidak bisa upload/edit master) | `Direksi2026!` |
| `wilayah961` | `kepala_wilayah` | Terkunci hanya ke wilayah `961` (`CENDANA PLUS`) (baca saja) | `Cendana2026!` |

## 4. Rekomendasi Keamanan untuk Data Produksi Asli
- **Wajib HTTPS:** Akses langsung lewat `http://185.181.63.86:27497` tidak terenkripsi. Pasang domain + HTTPS gratis (mis. **Cloudflare Tunnel** / reverse proxy), lalu set `FORCE_SECURE_COOKIE=true` di `.env`.
- **Backup Rutin:** Cadangkan folder `storage/` (terutama `storage/dasis.db` dan `storage/uploads/`) secara berkala ke penyimpanan kantor/Google Drive.
