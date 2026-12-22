/**
 * DASIS TA 2026/2027 - Google Apps Script Web App Backend
 * Membaca langsung 6 sheet Google Sheets dan menyajikan data ke Dashboard SPA.
 *
 * Cara pakai singkat:
 * 1. Buka Google Spreadsheet DASIS Anda -> Extensions -> Apps Script.
 * 2. Buat file: Code.gs, Index.html, Styles.html, Charts.html, App.html.
 * 3. Sesuaikan nama sheet di CONFIG.SHEETS di bawah jika berbeda.
 * 4. Klik Deploy -> New deployment -> Web app.
 */

var CONFIG = {
  // Kosongkan '' jika Apps Script dibuat langsung dari dalam Google Sheets (Extensions -> Apps Script).
  // Jika standalone di script.google.com, isi dengan ID Spreadsheet dari URL Google Sheets.
  SPREADSHEET_ID: 'ISI_DENGAN_ID_SPREADSHEET_DASIS_ANDA',

  // Spreadsheet kedua: DATA KEGIATAN SEBAR BROSUR TA 2627 (opsional, kosongkan '' jika tidak dipakai)
  BROSUR_SPREADSHEET_ID: 'ISI_DENGAN_ID_SPREADSHEET_SEBAR_BROSUR_ANDA',
  BROSUR_CAMPAIGN_SHEETS: ['DISKON 25%', 'DISKON 21%', 'SI 2026', 'SEMESTER 1', 'SEMESTER 2'],

  // Nama tab sheet di Google Spreadsheet (pencocokan fleksibel / case-insensitive / substring fallback)
  SHEETS: {
    allSmt: 'ALL SMT 2627',
    smt1: 'SMT 1 2627',
    smt2: 'SMT 2 2627',
    capaianTarget: 'Capaian Target',
    perhari: 'PERHARI ALL 2627',
    cekDasis: 'CEK DASIS perLOK',
  },

  // Opsional: batasi akses ke email tertentu (kosongkan [] untuk mengizinkan semua sesuai setting Deploy Web App)
  ALLOWED_EMAILS: [],

  // Opsional: kunci user tertentu hanya ke 1 kode wilayah, contoh: { 'kepala.bogor@domain.com': '961' }
  WILAYAH_SCOPES: {},

  // Akun default (wajib login via username & password)
  // Anda bisa mengubah username/password default di sini sebelum login pertama, atau lewat menu Kelola Akun.
  MASTER_ADMIN: {
    username: 'admin',
    password: 'admin123',
    displayName: 'Admin Master',
  },
  DEFAULT_VIEWER: {
    username: 'viewer',
    password: 'viewer123',
    displayName: 'Pengguna (Baca Saja)',
    role: 'nasional', // 'nasional' = lihat semua wilayah (baca saja); atau 'kepala_wilayah' + wilayahKode: '461'
    wilayahKode: null,
  },

  // Cache hasil baca spreadsheet selama 300 detik (5 menit) agar dashboard cepat
  CACHE_TTL_SEC: 300,
};

var CODES = ['V', 'H', 'E', 'F', 'G', 'P', 'B', 'C', 'D', 'K', 'A', 'S', 'U', 'T', 'R', 'Q'];

function doGet(e) {
  var tmpl = HtmlService.createTemplateFromFile('Index');
  return tmpl.evaluate()
    .setTitle('DASIS TA 2026/2027 - Dashboard Monitoring')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getActiveEmail_() {
  try {
    return (Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  } catch (e) {
    return '';
  }
}

function getSpreadsheet_() {
  if (CONFIG.SPREADSHEET_ID) {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Spreadsheet aktif tidak ditemukan. Isi CONFIG.SPREADSHEET_ID di Code.gs atau jalankan dari Extensions -> Apps Script di dalam Google Sheets.');
  }
  return ss;
}

function findSheet_(ss, targetName) {
  var exact = ss.getSheetByName(targetName);
  if (exact) return exact;
  var norm = targetName.replace(/\s+/g, ' ').trim().toUpperCase();
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    var n = all[i].getName().replace(/\s+/g, ' ').trim().toUpperCase();
    if (n === norm || n.indexOf(norm) >= 0) return all[i];
  }
  return null;
}

function getSheetDisplayRows_(ss, targetName) {
  var sh = findSheet_(ss, targetName);
  if (!sh) return null;
  return sh.getDataRange().getDisplayValues();
}

// ===== Helpers =====
function num_(s) {
  if (s === null || s === undefined) return null;
  var t = String(s).trim();
  if (!t || t === '#N/A' || t === '#DIV/0!' || t === '#REF!' || t === '#VALUE!') return null;
  var clean = t.replace(/^Rp\s*/i, '').replace(/\./g, '').replace(/,/g, '.').replace(/%$/, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return parseFloat(clean);
}

function intVal_(s) {
  var v = num_(s);
  return v === null ? 0 : Math.round(v);
}

function cleanStr_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
}

function toISO_(ddmmyyyy) {
  var t = cleanStr_(ddmmyyyy);
  var m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return '';
  var dd = ('0' + m[1]).slice(-2);
  var mm = ('0' + m[2]).slice(-2);
  return m[3] + '-' + mm + '-' + dd;
}

// ===== Parsers (identik dengan server.js / csv-etl.js) =====
function parseAllSmtRows_(rows, file) {
  var mapRow = function (r, level, parentCode) {
    var b26 = {};
    var b25 = {};
    for (var i = 0; i < CODES.length; i++) {
      b26[CODES[i]] = intVal_(r[31 + i]);
      b25[CODES[i]] = intVal_(r[49 + i]);
    }
    return {
      level: level, parentCode: parentCode || '',
      jmlArea: intVal_(r[0]), no: cleanStr_(r[1]), kode: cleanStr_(r[2]), nama: cleanStr_(r[3]),
      jmlLok: r[4] === '' ? null : intVal_(r[4]), rataan: num_(r[5]),
      ta2627: intVal_(r[6]), ta2526: intVal_(r[7]), selisihYoY: intVal_(r[8]), pctYoY: num_(r[9]),
      akhirTaLalu: intVal_(r[10]), selisihAkhir: intVal_(r[11]), pctAkhir: num_(r[12]),
      target: r[13] === '' ? null : intVal_(r[13]), selisihTarget: r[14] === '' ? null : intVal_(r[14]), pctTarget: num_(r[15]),
      tglAkhir: toISO_(r[16]), tglAkhirRaw: cleanStr_(r[16]), selisihHari: r[17] === '' ? null : intVal_(r[17]),
      batal: intVal_(r[18]), pctBatal: num_(r[19]), formSaja: intVal_(r[20]),
      angs: intVal_(r[21]), pctAngs: num_(r[22]), jTempo: intVal_(r[23]), pctJT: num_(r[24]),
      blmJT: intVal_(r[25]), pctBlmJT: num_(r[26]), lunas: intVal_(r[27]), pctLunas: num_(r[28]),
      lnAg: intVal_(r[29]), lnAgForm: intVal_(r[30]), b26: b26, b25: b25,
    };
  };

  var wilayah = [];
  for (var i = 5; i <= 19 && i < rows.length; i++) wilayah.push(mapRow(rows[i], 'WILAYAH', ''));
  var total = mapRow(rows[20], 'TOTAL', '');
  total.nama = 'JUMLAH';

  // Deteksi kode wilayah fokus dari baris 18 (index 17) atau area pertama
  var focusCode = (rows[17] && cleanStr_(rows[17][2])) || '961';
  var cendanaAreas = [26, 27, 28].filter(function (idx) { return !!rows[idx]; })
    .map(function (idx) { return mapRow(rows[idx], 'AREA', focusCode); });
  var cendanaAreasTotal = rows[29] ? mapRow(rows[29], 'TOTAL', focusCode) : null;

  var a1Code = (cendanaAreas[0] && cendanaAreas[0].kode) || '962';
  var a2Code = (cendanaAreas[1] && cendanaAreas[1].kode) || '963';
  var a3Code = (cendanaAreas[2] && cendanaAreas[2].kode) || '964';

  var cendanaLocations = [];
  [32, 33, 34, 35].forEach(function (idx) {
    if (rows[idx]) { var m = mapRow(rows[idx], 'LOKASI', a1Code); m.areaNama = cleanStr_(rows[idx][0]); cendanaLocations.push(m); }
  });
  [38, 39, 40].forEach(function (idx) {
    if (rows[idx]) { var m = mapRow(rows[idx], 'LOKASI', a2Code); m.areaNama = cleanStr_(rows[idx][0]); cendanaLocations.push(m); }
  });
  [43, 44, 45].forEach(function (idx) {
    if (rows[idx]) { var m = mapRow(rows[idx], 'LOKASI', a3Code); m.areaNama = cleanStr_(rows[idx][0]); cendanaLocations.push(m); }
  });
  if (rows[48]) {
    var u1 = mapRow(rows[48], 'UNIT_MITRA', focusCode);
    u1.areaNama = cleanStr_(rows[48][0]);
    cendanaLocations.push(u1);
  }
  var smaitOutsideTotal = null;
  if (rows[53]) {
    smaitOutsideTotal = mapRow(rows[53], 'UNIT_MITRA', a3Code);
    smaitOutsideTotal.areaNama = cleanStr_(rows[53][0]);
    smaitOutsideTotal.outsideTotal = true;
  }

  return {
    meta: {
      file: file,
      snapshotDate: '2026-12-19',
      snapshotLabel: (rows[2] && cleanStr_(rows[2][3])) || 'Sabtu, 19 Desember 2026',
      updateTime: (rows[0] && cleanStr_(rows[0][3])) || '16.19 WIB',
      totalRows: rows.length,
      totalCols: rows[0].length,
    },
    total: total,
    wilayah: wilayah,
    cendanaAreas: cendanaAreas,
    cendanaAreasTotal: cendanaAreasTotal,
    cendanaLocations: cendanaLocations,
    cendanaGrandTotal: rows[51] ? mapRow(rows[51], 'TOTAL', focusCode) : total,
    smaitOutsideTotal: smaitOutsideTotal,
  };
}

function parseSmtRows_(rows, file) {
  var mapRow = function (r, level) {
    var b26 = {}, b25 = {}, b25End = {};
    for (var i = 0; i < CODES.length; i++) {
      b26[CODES[i]] = intVal_(r[32 + i]);
      b25[CODES[i]] = intVal_(r[50 + i]);
      b25End[CODES[i]] = intVal_(r[86 + i]);
    }
    return {
      level: level,
      jmlArea: r[0] === '' ? null : intVal_(r[0]), no: cleanStr_(r[1]), kode: cleanStr_(r[2]), nama: cleanStr_(r[3]),
      jmlLok: r[5] === '' ? null : intVal_(r[5]), rataan: num_(r[6]),
      ta2627: intVal_(r[7]), ta2526: intVal_(r[8]), selisihYoY: intVal_(r[9]), pctYoY: num_(r[10]),
      akhirTaLalu: intVal_(r[11]), selisihAkhir: intVal_(r[12]), pctAkhir: num_(r[13]),
      target: r[14] === '' ? null : intVal_(r[14]), selisihTarget: r[15] === '' ? null : intVal_(r[15]), pctTarget: num_(r[16]),
      tglAkhir: toISO_(r[17]), tglAkhirRaw: cleanStr_(r[17]), selisihHari: r[18] === '' ? null : intVal_(r[18]),
      batal: intVal_(r[19]), pctBatal: num_(r[20]), formSaja: intVal_(r[21]),
      angs: intVal_(r[22]), pctAngs: num_(r[23]), jTempo: intVal_(r[24]), pctJT: num_(r[25]),
      blmJT: intVal_(r[26]), pctBlmJT: num_(r[27]), lunas: intVal_(r[28]), pctLunas: num_(r[29]),
      lnAg: intVal_(r[30]), lnAgForm: intVal_(r[31]), b26: b26, b25: b25, b25End: b25End,
    };
  };
  var wilayah = [];
  for (var i = 5; i <= 19 && i < rows.length; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  var total = mapRow(rows[20], 'TOTAL');
  total.nama = 'JUMLAH';
  return {
    meta: { file: file, snapshotDate: '2026-12-19', baseDate: rows[1] ? cleanStr_(rows[1][3]) : '', totalRows: rows.length, totalCols: rows[0].length },
    total: total,
    wilayah: wilayah,
  };
}

function parseCapaianTargetRows_(rows, file) {
  var errorNACount = 0;
  var mapRow = function (r, level) {
    var rawT12 = cleanStr_(r[9]);
    if (rawT12 === '#N/A') errorNACount++;
    var targetAll = num_(r[4]);
    var realisasiAll = num_(r[5]);
    var realisasi12Lalu = num_(r[8]);
    var target12 = num_(r[9]);
    var realisasi12 = num_(r[10]);
    return {
      level: level, parent: cleanStr_(r[0]), no: cleanStr_(r[1]), kode: cleanStr_(r[2]), nama: cleanStr_(r[3]),
      targetAll: targetAll === null ? null : Math.round(targetAll),
      realisasiAll: realisasiAll === null ? null : Math.round(realisasiAll),
      pctAll: num_(r[6]),
      realisasi12Lalu: realisasi12Lalu === null ? null : Math.round(realisasi12Lalu),
      target12: target12 === null ? null : Math.round(target12),
      target12Raw: rawT12,
      realisasi12: realisasi12 === null ? null : Math.round(realisasi12),
      pct12: num_(r[11]),
    };
  };
  var wilayah = [];
  for (var i = 5; i <= 19 && i < rows.length; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  var total = mapRow(rows[20], 'TOTAL');
  var valid12 = wilayah.filter(function (w) { return w.target12 !== null; });
  total.target12ValidSum = valid12.reduce(function (a, b) { return a + b.target12; }, 0);
  total.realisasi12ValidSum = valid12.reduce(function (a, b) { return a + (b.realisasi12 || 0); }, 0);
  total.excluded12Count = wilayah.length - valid12.length;

  var cendanaAreas = [];
  var mode = 'NONE';
  for (var j = 90; j < rows.length; j++) {
    var r = rows[j];
    var c3 = cleanStr_(r[3]);
    var up3 = c3.toUpperCase();
    if (up3 === 'NAMA AREA') { mode = 'AREA'; continue; }
    if (up3 === 'LOKASI NF' || up3 === 'NAMA LOKASI') { mode = 'LOKASI'; continue; }
    if (!c3 || up3 === 'TOTAL' || up3.indexOf('WILAYAH ') === 0) continue;
    if (mode === 'AREA' && cleanStr_(r[1])) cendanaAreas.push(mapRow(r, 'AREA'));
  }
  return { meta: { file: file, totalRows: rows.length, totalCols: rows[0].length, errorNACount: errorNACount }, total: total, wilayah: wilayah, cendanaAreas: cendanaAreas };
}

function parsePerhariRows_(rows, file) {
  var dateCols = [];
  for (var c = 5; c < rows[4].length - 1; c++) {
    var iso = toISO_(rows[4][c]);
    if (iso) dateCols.push({ idx: c, iso: iso });
  }
  var lastActiveIdx = 0;
  for (var i = 0; i < dateCols.length; i++) {
    if (intVal_(rows[20][dateCols[i].idx]) > 0) lastActiveIdx = i;
  }
  var activeDates = dateCols.slice(0, lastActiveIdx + 1);
  var extractSeries = function (r, level, extraKey, extraVal) {
    var obj = {
      kode: cleanStr_(r[2]),
      nama: cleanStr_(r[3]),
      level: level,
      daily: activeDates.map(function (d) { return intVal_(r[d.idx]); }),
    };
    if (extraKey) obj[extraKey] = extraVal;
    return obj;
  };

  var wilayah = [];
  for (var w = 5; w <= 19 && w < rows.length; w++) wilayah.push(extractSeries(rows[w], 'WILAYAH'));
  var total = extractSeries(rows[20], 'TOTAL');
  total.nama = 'TOTAL NASIONAL';

  var cendanaAreas = [];
  [24, 25, 26, 27].forEach(function (idx) {
    if (rows[idx] && cleanStr_(rows[idx][3]) && cleanStr_(rows[idx][3]).toUpperCase() !== 'TOTAL') {
      cendanaAreas.push(extractSeries(rows[idx], 'AREA', 'parent', cleanStr_(rows[idx][0])));
    }
  });

  var cendanaLokasi = [];
  for (var k = 33; k < rows.length; k++) {
    var r = rows[k];
    var c3 = cleanStr_(r[3]);
    var up3 = c3.toUpperCase();
    if (!c3 || up3 === 'TOTAL' || up3.indexOf('REKAP/HARI') === 0 || up3 === 'LOKASI NF' || up3.indexOf('WILAYAH ') === 0) continue;
    cendanaLokasi.push(extractSeries(r, 'LOKASI', 'area', cleanStr_(r[0])));
  }

  var refErrorCount = 0;
  for (var ri = 0; ri < rows.length; ri++) {
    for (var ci = 0; ci < rows[ri].length; ci++) {
      if (String(rows[ri][ci]).indexOf('#REF!') >= 0) refErrorCount++;
    }
  }

  return {
    meta: { file: file, totalRows: rows.length, totalCols: rows[0].length, lastActiveDate: activeDates.length ? activeDates[activeDates.length - 1].iso : '', refErrorCount: refErrorCount },
    dates: activeDates.map(function (d) { return d.iso; }),
    total: total, wilayah: wilayah, cendanaAreas: cendanaAreas, cendanaLokasi: cendanaLokasi,
  };
}

function parseCekDasisRows_(rows, file) {
  var siswa = [];
  var sumFormulaMismatch = 0;
  for (var i = 2; i < rows.length; i++) {
    var r = rows[i];
    if (r.length < 19 || !cleanStr_(r[5])) continue;
    var biayaFormulir = intVal_(r[9]);
    var biayaPaket = intVal_(r[10]);
    var biayaDiskon = intVal_(r[11]);
    var jmlBiaya = intVal_(r[12]);
    var jmlBayar = intVal_(r[13]);
    var tagihan = intVal_(r[14]);
    if (biayaFormulir + biayaPaket - biayaDiskon !== jmlBiaya) sumFormulaMismatch++;
    var rawJT = cleanStr_(r[18]);
    siswa.push([
      toISO_(r[0]), cleanStr_(r[1]), cleanStr_(r[2]), cleanStr_(r[3]), cleanStr_(r[4]),
      cleanStr_(r[5]), cleanStr_(r[6]), cleanStr_(r[7]), cleanStr_(r[8]),
      biayaFormulir, biayaPaket, biayaDiskon, jmlBiaya, jmlBayar, tagihan,
      cleanStr_(r[15]), cleanStr_(r[16]) !== '', toISO_(r[17]), rawJT === '' ? null : num_(rawJT),
    ]);
  }
  return {
    meta: { file: file, row1Summary: rows[0] ? cleanStr_(rows[0][8]) : '', totalRows: rows.length, totalCols: rows[0] ? rows[0].length : 19, studentCount: siswa.length, sumFormulaMismatch: sumFormulaMismatch },
    rows: siswa,
  };
}

function buildDataQuality_(ds) {
  var allSmt = ds.allSmt, smt1 = ds.smt1, smt2 = ds.smt2, capaianTarget = ds.capaianTarget, perhari = ds.perhari, cekDasis = ds.cekDasis;
  var cekActive = cekDasis.rows.filter(function (r) { return !r[16]; });
  var cekBatal = cekDasis.rows.filter(function (r) { return r[16]; });
  var perhariSum = perhari.total.daily.reduce(function (a, b) { return a + b; }, 0);

  return {
    reconciliation: [
      { sumber: 'ALL SMT (' + allSmt.meta.file + ')', cakupan: 'Nasional (LN+AG)', jumlah: allSmt.total.ta2627, catatan: 'Langsung dari Google Sheets' },
      { sumber: 'SMT 1 + SMT 2 (Gabungan)', cakupan: 'Nasional (LN+AG)', jumlah: smt1.total.ta2627 + smt2.total.ta2627, catatan: 'SMT 1 (' + smt1.total.ta2627 + ') + SMT 2 (' + smt2.total.ta2627 + ')' },
      { sumber: 'PERHARI (' + perhari.meta.file + ')', cakupan: 'Kumulatif s.d. ' + perhari.meta.lastActiveDate, jumlah: perhariSum, catatan: 'Selisih ' + (perhariSum - allSmt.total.ta2627) + ' vs ALL SMT' },
      { sumber: 'Capaian Target (Organik)', cakupan: 'Khusus lokasi organik', jumlah: capaianTarget.total.realisasiAll, catatan: 'Tidak mencakup unit kerjasama/mitra' },
      { sumber: 'CEK DASIS perLOK (Aktif)', cakupan: 'Wilayah Fokus', jumlah: cekActive.length, catatan: 'Total baris: ' + cekDasis.rows.length + ' (' + cekBatal.length + ' batal)' },
    ],
    issues: [
      {
        severity: 'Tinggi',
        kategori: 'Sinkronisasi Lintas Sheet',
        judul: 'Perbandingan total antar sheet',
        detail: 'ALL SMT = ' + allSmt.total.ta2627 + ', SMT 1 + SMT 2 = ' + (smt1.total.ta2627 + smt2.total.ta2627) + ', PERHARI kumulatif = ' + perhariSum + '.',
      },
      {
        severity: 'Sedang',
        kategori: 'Audit Nominal',
        judul: cekDasis.meta.sumFormulaMismatch + ' baris memiliki selisih hitung biaya',
        detail: 'Baris di CEK DASIS perLOK dengan (Biaya Formulir + Biaya Paket - Biaya Diskon) berbeda dari kolom JML BIAYA.',
      },
      {
        severity: 'Sedang',
        kategori: 'Error Formula Sumber',
        judul: 'Error spreadsheet dinormalisasi (#N/A: ' + capaianTarget.meta.errorNACount + ', #REF!: ' + perhari.meta.refErrorCount + ')',
        detail: 'Nilai error formula otomatis dikonversi menjadi NULL agar tidak merusak tampilan.',
      },
    ],
  };
}

function parseBrosurCampaignSheet_(rows, name) {
  var locations = [];
  var currentArea = 'Area 1';
  for (var i = 5; i < Math.min(rows.length, 32); i++) {
    var r = rows[i];
    if (!r) continue;
    var c0 = cleanStr_(r[0]);
    var c1 = cleanStr_(r[1]);
    var c2 = cleanStr_(r[2]);
    if (c0.toUpperCase().indexOf('AREA') === 0 || c1.toUpperCase().indexOf('AREA') === 0) {
      currentArea = c1 || c0;
      continue;
    }
    var kode = /^\d{2,4}$/.test(c1) ? c1 : (/^\d{2,4}$/.test(c0) ? c0 : '');
    if (kode && c2 && c2.toUpperCase() !== 'TOTAL' && c2.toUpperCase() !== 'JUMLAH') {
      var diterima = intVal_(r[6] !== '' ? r[6] : r[3]);
      var disebar = intVal_(r[7]);
      var petugas = intVal_(r[8]);
      var sisa = r[9] !== '' ? intVal_(r[9]) : (diterima - disebar);
      locations.push({ area: currentArea, kode: kode, nama: c2, diterima: diterima, disebar: disebar, petugas: petugas, sisa: sisa });
    }
  }
  return {
    name: name,
    diterima: locations.reduce(function (a, b) { return a + b.diterima; }, 0),
    disebar: locations.reduce(function (a, b) { return a + b.disebar; }, 0),
    petugas: locations.reduce(function (a, b) { return a + b.petugas; }, 0),
    sisa: locations.reduce(function (a, b) { return a + b.sisa; }, 0),
    locations: locations,
  };
}

function readSebarBrosur_() {
  if (!CONFIG.BROSUR_SPREADSHEET_ID) return null;
  try {
    var ss = SpreadsheetApp.openById(CONFIG.BROSUR_SPREADSHEET_ID);
    var campaigns = [];
    for (var i = 0; i < CONFIG.BROSUR_CAMPAIGN_SHEETS.length; i++) {
      var name = CONFIG.BROSUR_CAMPAIGN_SHEETS[i];
      var rows = getSheetDisplayRows_(ss, name);
      if (rows && rows.length >= 8) campaigns.push(parseBrosurCampaignSheet_(rows, name));
    }
    return { meta: { file: ss.getName(), campaignCount: campaigns.length }, campaigns: campaigns };
  } catch (e) {
    return { meta: { file: 'Sebar Brosur (gagal dibaca)', error: e.message, campaignCount: 0 }, campaigns: [] };
  }
}

function readAllFromSpreadsheet_() {
  var ss = getSpreadsheet_();
  var required = ['allSmt', 'smt1', 'smt2', 'capaianTarget', 'perhari', 'cekDasis'];
  var raw = {};
  var missing = [];

  for (var i = 0; i < required.length; i++) {
    var k = required[i];
    var rows = getSheetDisplayRows_(ss, CONFIG.SHEETS[k]);
    if (!rows || rows.length < 3) missing.push(CONFIG.SHEETS[k]);
    else raw[k] = rows;
  }
  if (missing.length) {
    throw new Error('Sheet berikut tidak ditemukan di Google Spreadsheet: ' + missing.join(', ') + '. Periksa CONFIG.SHEETS di Code.gs.');
  }

  var ds = {
    allSmt: parseAllSmtRows_(raw.allSmt, CONFIG.SHEETS.allSmt),
    smt1: parseSmtRows_(raw.smt1, CONFIG.SHEETS.smt1),
    smt2: parseSmtRows_(raw.smt2, CONFIG.SHEETS.smt2),
    capaianTarget: parseCapaianTargetRows_(raw.capaianTarget, CONFIG.SHEETS.capaianTarget),
    perhari: parsePerhariRows_(raw.perhari, CONFIG.SHEETS.perhari),
    cekDasis: parseCekDasisRows_(raw.cekDasis, CONFIG.SHEETS.cekDasis),
    sebarBrosur: readSebarBrosur_(),
  };
  ds.generatedAt = new Date().toISOString();
  ds.codes = CODES;
  ds.dataQuality = buildDataQuality_(ds);
  return ds;
}

// ===== Auth & User Management (PropertiesService + CacheService) =====
function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function hashGasPassword_(plain) {
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  return 'sha256$' + salt + '$' + sha256Hex_(salt + ':' + plain);
}

function verifyGasPassword_(plain, stored) {
  var parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'sha256') return false;
  return sha256Hex_(parts[1] + ':' + plain) === parts[2];
}

function loadUsers_() {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('DASIS_USERS_V1');
  var users = [];
  if (raw) {
    try { users = JSON.parse(raw); } catch (e) { users = []; }
  }
  var masterU = String(CONFIG.MASTER_ADMIN.username || 'admin').trim().toLowerCase();
  var changed = false;
  if (!users.some(function (u) { return u.username === masterU; })) {
    users.unshift({
      username: masterU,
      display_name: CONFIG.MASTER_ADMIN.displayName || 'Admin Master',
      role: 'super_admin',
      wilayah_kode: null,
      password_hash: hashGasPassword_(CONFIG.MASTER_ADMIN.password || 'admin123'),
      created_at: new Date().toISOString(),
    });
    changed = true;
  }
  if (CONFIG.DEFAULT_VIEWER && CONFIG.DEFAULT_VIEWER.username) {
    var viewerU = String(CONFIG.DEFAULT_VIEWER.username).trim().toLowerCase();
    if (!users.some(function (u) { return u.username === viewerU; })) {
      users.push({
        username: viewerU,
        display_name: CONFIG.DEFAULT_VIEWER.displayName || 'Pengguna (Baca Saja)',
        role: CONFIG.DEFAULT_VIEWER.role || 'nasional',
        wilayah_kode: CONFIG.DEFAULT_VIEWER.wilayahKode || null,
        password_hash: hashGasPassword_(CONFIG.DEFAULT_VIEWER.password || 'viewer123'),
        created_at: new Date().toISOString(),
      });
      changed = true;
    }
  }
  if (changed) props.setProperty('DASIS_USERS_V1', JSON.stringify(users));
  return users;
}

function saveUsers_(users) {
  PropertiesService.getScriptProperties().setProperty('DASIS_USERS_V1', JSON.stringify(users));
}

function sanitizeUsers_(users) {
  return users.map(function (u) {
    return {
      username: u.username,
      display_name: u.display_name,
      role: u.role,
      wilayah_kode: u.wilayah_kode || null,
      created_at: u.created_at || '',
    };
  });
}

function getSessionUser_(token) {
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var raw = cache.get('SID_' + token);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function authMe(token) {
  var u = getSessionUser_(token);
  if (!u) return { authenticated: false, serverMode: true };
  return { authenticated: true, serverMode: true, user: u };
}

function authLogin(username, password) {
  var uname = String(username || '').trim().toLowerCase();
  var pass = String(password || '');
  var users = loadUsers_();
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (users[i].username === uname) { found = users[i]; break; }
  }
  if (!found || !verifyGasPassword_(pass, found.password_hash)) {
    throw new Error('Username atau password salah.');
  }
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var userObj = {
    username: found.username,
    displayName: found.display_name,
    role: found.role,
    wilayahKode: found.wilayah_kode || null,
    canUpload: false,
    canEditLabels: found.role === 'super_admin',
  };
  CacheService.getScriptCache().put('SID_' + token, JSON.stringify(userObj), 21600);
  return { ok: true, token: token, user: userObj };
}

function authLogout(token) {
  if (token) CacheService.getScriptCache().remove('SID_' + token);
  return { ok: true };
}

// ===== Public Endpoints (dipanggil via google.script.run) =====
function getDashboardBootstrap(forceRefresh, token) {
  var sessionUser = getSessionUser_(token);
  if (!sessionUser) {
    throw new Error('Sesi berakhir atau belum login. Silakan masuk terlebih dahulu.');
  }

  var ds = readAllFromSpreadsheet_();
  var scopedKode = sessionUser.role === 'kepala_wilayah' && sessionUser.wilayahKode ? sessionUser.wilayahKode : null;
  if (scopedKode) {
    var filterWil = function (obj) {
      var m = obj.wilayah.filter(function (w) { return w.kode === scopedKode; });
      return Object.assign({}, obj, { wilayah: m, total: m[0] || obj.total });
    };
    ds.allSmt = filterWil(ds.allSmt);
    ds.smt1 = filterWil(ds.smt1);
    ds.smt2 = filterWil(ds.smt2);
    ds.capaianTarget = filterWil(ds.capaianTarget);
  }

  var props = PropertiesService.getScriptProperties();
  var savedLabels = {};
  try {
    savedLabels = JSON.parse(props.getProperty('KODE_LABELS') || '{}');
  } catch (e) {}

  return {
    user: sessionUser,
    dbMode: 'google_sheets',
    kodeLabels: savedLabels,
    users: sessionUser.role === 'super_admin' ? sanitizeUsers_(loadUsers_()) : [],
    data: ds,
  };
}

function saveKodeLabels(labels, token) {
  var u = getSessionUser_(token);
  if (!u || u.role !== 'super_admin') throw new Error('Hanya Admin Master yang dapat mengubah label kode.');
  var props = PropertiesService.getScriptProperties();
  props.setProperty('KODE_LABELS', JSON.stringify(labels || {}));
  return { ok: true, kodeLabels: labels || {} };
}

function saveUserAccount(payload, token) {
  var u = getSessionUser_(token);
  if (!u || u.role !== 'super_admin') throw new Error('Hanya Admin Master yang dapat mengelola akun.');
  var uname = String(payload.username || '').trim().toLowerCase();
  var displayName = String(payload.displayName || uname).trim();
  var pass = String(payload.password || '');
  var role = ['super_admin', 'nasional', 'kepala_wilayah', 'keuangan'].indexOf(payload.role) >= 0 ? payload.role : 'nasional';
  var wilayahKode = role === 'kepala_wilayah' ? String(payload.wilayahKode || '').trim() : null;
  if (!/^[a-z0-9._-]{3,32}$/.test(uname)) throw new Error('Username harus 3-32 karakter (huruf kecil, angka, titik, garis bawah).');
  if (pass.length < 6) throw new Error('Password minimal 6 karakter.');

  var users = loadUsers_();
  var existingIdx = -1;
  for (var i = 0; i < users.length; i++) {
    if (users[i].username === uname) { existingIdx = i; break; }
  }
  if (existingIdx >= 0) {
    users[existingIdx].display_name = displayName;
    users[existingIdx].role = role;
    users[existingIdx].wilayah_kode = wilayahKode;
    users[existingIdx].password_hash = hashGasPassword_(pass);
  } else {
    users.push({
      username: uname,
      display_name: displayName,
      role: role,
      wilayah_kode: wilayahKode,
      password_hash: hashGasPassword_(pass),
      created_at: new Date().toISOString(),
    });
  }
  saveUsers_(users);
  return { ok: true, users: sanitizeUsers_(users) };
}

function deleteUserAccount(username, token) {
  var u = getSessionUser_(token);
  if (!u || u.role !== 'super_admin') throw new Error('Hanya Admin Master yang dapat menghapus akun.');
  var uname = String(username || '').trim().toLowerCase();
  var masterU = String(CONFIG.MASTER_ADMIN.username || 'masteradmin').trim().toLowerCase();
  if (!uname || uname === u.username || uname === masterU) {
    throw new Error('Akun Admin Master atau akun yang sedang login tidak bisa dihapus.');
  }
  var users = loadUsers_().filter(function (x) { return x.username !== uname; });
  saveUsers_(users);
  return { ok: true, users: sanitizeUsers_(users) };
}
