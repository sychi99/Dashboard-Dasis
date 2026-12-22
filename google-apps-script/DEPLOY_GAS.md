# Panduan Deploy ke Google Apps Script (Web App)

Versi ini membaca **langsung 6 tab di Google Sheets** tanpa perlu upload CSV manual, gratis, dan otomatis HTTPS lewat Google.

## 1. Pastikan Nama Tab di Google Sheets
Buka Google Spreadsheet DASIS Anda (berisi 6 tab):
1. `ALL SMT 2627`
2. `SMT 1 2627`
3. `SMT 2 2627`
4. `Capaian Target`
5. `PERHARI ALL 2627`
6. `CEK DASIS perLOK`

*(Jika nama tab di Google Sheets Anda sedikit berbeda, cukup ubah di objek `CONFIG.SHEETS` bagian atas `Code.gs`.)*

## 2. Buat Project Standalone di `script.google.com` (Cocok untuk Sheet yang Dilindungi / View-Only)
Jika Google Sheets Anda **dilindungi** sehingga menu **Extensions -> Apps Script** tidak muncul/terkunci, Anda **tidak perlu** membukanya dari dalam sheet:

1. Buka [https://script.google.com](https://script.google.com) dengan akun Google Anda yang memiliki akses baca (*Viewer*) ke sheet tersebut, lalu klik **New project**.
2. Ambil **ID Spreadsheet** dari URL Google Sheets yang dilindungi:
   `https://docs.google.com/spreadsheets/d/`**`ID_SPREADSHEET_DI_SINI`**`/edit`
3. Ganti isi file bawaan `Code.gs` dengan isi [Code.gs](Code.gs), lalu masukkan ID tadi ke baris `SPREADSHEET_ID`:
   ```javascript
   SPREADSHEET_ID: 'ID_SPREADSHEET_DI_SINI',
   ```
4. Klik ikon **`+` -> HTML** sebanyak **4 kali** dan buat file dengan nama persis seperti ini (case-sensitive):
   - `Index` (salin isi [Index.html](Index.html))
   - `Styles` (salin isi [Styles.html](Styles.html))
   - `Charts` (salin isi [Charts.html](Charts.html))
   - `App` (salin isi [App.html](App.html))
5. Klik **Save** (`Ctrl+S`).

> **Fallback jika `openById` tetap ditolak oleh pemilik sheet:** Buat 1 Google Sheet baru milik Anda sendiri, lalu tarik data masing-masing tab memakai rumus `=IMPORTRANGE("URL_SHEET_ASLI", "'ALL SMT 2627'!A1:CF60")` (klik **Allow access** sekali saja), lalu arahkan `SPREADSHEET_ID` ke sheet baru milik Anda tersebut.

## 3. Deploy sebagai Web App
1. Klik **Deploy -> New deployment**.
2. Klik ikon gir -> pilih **Web app**.
3. Isi:
   - **Description:** `DASIS Dashboard v1`
   - **Execute as:** `Me` (akun pemilik sheet)
   - **Who has access:** pilih sesuai kebutuhan (`Anyone within <Domain Kantor>` untuk keamanan internal, atau `Only myself` untuk uji coba awal).
4. Klik **Deploy** -> izinkan akses Google Sheets saat diminta (**Authorize access**).
5. Buka URL `https://script.google.com/macros/s/.../exec` yang muncul!

## 4. Opsional: Batasi Akses per Email / Wilayah
Di bagian atas `Code.gs`, Anda bisa mengisi:
- `ALLOWED_EMAILS: ['admin@kantor.com', 'direksi@kantor.com']` untuk membatasi email yang boleh masuk.
- `WILAYAH_SCOPES: { 'kepala.wilayah@kantor.com': '961' }` untuk mengunci akun tertentu hanya melihat 1 kode wilayah.

## 5. Cara Update Tampilan di Masa Depan
Jika Anda mengubah file di folder `dashboard/`, cukup jalankan:
```bash
node scripts/build-gas.js
```
File `Index.html`, `Styles.html`, `Charts.html`, dan `App.html` di folder `google-apps-script/` akan otomatis diperbarui, lalu tinggal salin ulang ke Apps Script dan buat versi deployment baru (**Deploy -> Manage deployments -> Edit -> New version**).
