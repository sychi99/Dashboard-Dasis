const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'dashboard');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\r') { if (text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function readCSV(fileName) {
  const p = path.join(ROOT, fileName);
  const raw = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  return parseCSV(raw);
}

function num(s) {
  if (s === null || s === undefined) return null;
  const t = String(s).trim();
  if (!t || t === '#N/A' || t === '#DIV/0!' || t === '#REF!') return null;
  const clean = t.replace(/^Rp\s*/i, '').replace(/\./g, '').replace(/,/g, '.').replace(/%$/, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return parseFloat(clean);
}

function intVal(s) {
  const v = num(s);
  return v === null ? 0 : Math.round(v);
}

function cleanStr(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function toISO(ddmmyyyy) {
  const t = cleanStr(ddmmyyyy);
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

const CODES = ['V', 'H', 'E', 'F', 'G', 'P', 'B', 'C', 'D', 'K', 'A', 'S', 'U', 'T', 'R', 'Q'];

// ---------- 1. Parse ALL SMT ----------
function parseAllSmt() {
  const file = 'CLONE_FIKTIF_WIL_CENDANA_PLUS_DASIS_TA_26_27.csv';
  const rows = readCSV(file);
  const mapRow = (r, level, parentCode = '') => {
    const b26 = {};
    const b25 = {};
    CODES.forEach((c, i) => {
      b26[c] = intVal(r[31 + i]);
      b25[c] = intVal(r[49 + i]);
    });
    return {
      level,
      parentCode,
      jmlArea: intVal(r[0]),
      no: cleanStr(r[1]),
      kode: cleanStr(r[2]),
      nama: cleanStr(r[3]),
      jmlLok: r[4] === '' ? null : intVal(r[4]),
      rataan: num(r[5]),
      ta2627: intVal(r[6]),
      ta2526: intVal(r[7]),
      selisihYoY: intVal(r[8]),
      pctYoY: num(r[9]),
      akhirTaLalu: intVal(r[10]),
      selisihAkhir: intVal(r[11]),
      pctAkhir: num(r[12]),
      target: r[13] === '' ? null : intVal(r[13]),
      selisihTarget: r[14] === '' ? null : intVal(r[14]),
      pctTarget: num(r[15]),
      tglAkhir: toISO(r[16]),
      tglAkhirRaw: cleanStr(r[16]),
      selisihHari: r[17] === '' ? null : intVal(r[17]),
      batal: intVal(r[18]),
      pctBatal: num(r[19]),
      formSaja: intVal(r[20]),
      angs: intVal(r[21]),
      pctAngs: num(r[22]),
      jTempo: intVal(r[23]),
      pctJT: num(r[24]),
      blmJT: intVal(r[25]),
      pctBlmJT: num(r[26]),
      lunas: intVal(r[27]),
      pctLunas: num(r[28]),
      lnAg: intVal(r[29]),
      lnAgForm: intVal(r[30]),
      b26,
      b25,
    };
  };

  const wilayah = [];
  for (let i = 5; i <= 19; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  const total = mapRow(rows[20], 'TOTAL');
  total.nama = 'JUMLAH';

  const cendanaAreas = [26, 27, 28].map(i => mapRow(rows[i], 'AREA', '961'));
  const cendanaAreasTotal = mapRow(rows[29], 'TOTAL', '961');

  const cendanaLocations = [
    ...[32, 33, 34, 35].map(i => ({ ...mapRow(rows[i], 'LOKASI', '962'), areaNama: cleanStr(rows[i][0]) })),
    ...[38, 39, 40].map(i => ({ ...mapRow(rows[i], 'LOKASI', '963'), areaNama: cleanStr(rows[i][0]) })),
    ...[43, 44, 45].map(i => ({ ...mapRow(rows[i], 'LOKASI', '964'), areaNama: cleanStr(rows[i][0]) })),
    { ...mapRow(rows[48], 'UNIT_MITRA', '961'), areaNama: cleanStr(rows[48][0]) },
  ];
  const smaitOutsideTotal = { ...mapRow(rows[53], 'UNIT_MITRA', '964'), areaNama: cleanStr(rows[53][0]), outsideTotal: true };

  return {
    meta: { file, snapshotDate: '2026-12-19', snapshotLabel: 'Sabtu, 19 Desember 2026', updateTime: '16.19 WIB', totalRows: rows.length, totalCols: rows[0].length },
    total,
    wilayah,
    cendanaAreas,
    cendanaAreasTotal,
    cendanaLocations,
    cendanaGrandTotal: mapRow(rows[51], 'TOTAL', '961'),
    smaitOutsideTotal,
  };
}

// ---------- 2. Parse SMT 1 & SMT 2 ----------
function parseSmt(file) {
  const rows = readCSV(file);
  const mapRow = (r, level, parentName = '') => {
    const b26 = {};
    const b25 = {};
    const b25End = {};
    CODES.forEach((c, i) => {
      b26[c] = intVal(r[32 + i]);
      b25[c] = intVal(r[50 + i]);
      b25End[c] = intVal(r[86 + i]);
    });
    return {
      level,
      parentName,
      jmlArea: r[0] === '' ? null : intVal(r[0]),
      no: cleanStr(r[1]),
      kode: cleanStr(r[2]),
      nama: cleanStr(r[3]),
      jmlLok: r[5] === '' ? null : intVal(r[5]),
      rataan: num(r[6]),
      ta2627: intVal(r[7]),
      ta2526: intVal(r[8]),
      selisihYoY: intVal(r[9]),
      pctYoY: num(r[10]),
      akhirTaLalu: intVal(r[11]),
      selisihAkhir: intVal(r[12]),
      pctAkhir: num(r[13]),
      target: r[14] === '' ? null : intVal(r[14]),
      selisihTarget: r[15] === '' ? null : intVal(r[15]),
      pctTarget: num(r[16]),
      tglAkhir: toISO(r[17]),
      tglAkhirRaw: cleanStr(r[17]),
      selisihHari: r[18] === '' ? null : intVal(r[18]),
      batal: intVal(r[19]),
      pctBatal: num(r[20]),
      formSaja: intVal(r[21]),
      angs: intVal(r[22]),
      pctAngs: num(r[23]),
      jTempo: intVal(r[24]),
      pctJT: num(r[25]),
      blmJT: intVal(r[26]),
      pctBlmJT: num(r[27]),
      lunas: intVal(r[28]),
      pctLunas: num(r[29]),
      lnAg: intVal(r[30]),
      lnAgForm: intVal(r[31]),
      b26,
      b25,
      b25End,
    };
  };

  const wilayah = [];
  for (let i = 5; i <= 19; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  const total = mapRow(rows[20], 'TOTAL');
  total.nama = 'JUMLAH';

  // Parse area & location sections after row 22
  const areas = [];
  const lokasi = [];
  let section = 'AREA';
  let currentWilayahCode = '';
  for (let i = 21; i < rows.length; i++) {
    const r = rows[i];
    const c0 = cleanStr(r[0]);
    const c3 = cleanStr(r[3]);
    if (!c3 && !c0) continue;
    const up3 = c3.toUpperCase();
    const up0 = c0.toUpperCase();
    if (up3 === 'NAMA AREA' || up3 === 'NAMA WILAYAH') {
      section = 'AREA';
      currentWilayahCode = cleanStr(r[0]);
      continue;
    }
    if (up3 === 'LOKASI NF' || up3 === 'NAMA LOKASI') {
      section = 'LOKASI';
      continue;
    }
    if (up3 === 'TOTAL' || up3 === 'JUMLAH') continue;
    if (up0.startsWith('WILAYAH ') && !cleanStr(r[1])) {
      section = 'LOKASI';
      continue;
    }
    const item = mapRow(r, section, c0);
    item.parentWilayah = currentWilayahCode;
    if (section === 'AREA' && r[1] !== '') areas.push(item);
    else if (section === 'LOKASI' && r[1] !== '') lokasi.push(item);
  }

  return {
    meta: { file, snapshotDate: '2026-12-19', baseDate: cleanStr(rows[1][3]), totalRows: rows.length, totalCols: rows[0].length },
    total,
    wilayah,
    areas,
    lokasi,
  };
}

// ---------- 3. Parse Capaian Target ----------
function parseCapaianTarget() {
  const file = 'CLONE_FIKTIF_Capaian_Target.csv';
  const rows = readCSV(file);
  let errorNACount = 0;

  const mapRow = (r, level) => {
    const rawT12 = cleanStr(r[9]);
    if (rawT12 === '#N/A') errorNACount++;
    const targetAll = num(r[4]);
    const realisasiAll = num(r[5]);
    const realisasi12Lalu = num(r[8]);
    const target12 = num(r[9]);
    const realisasi12 = num(r[10]);
    return {
      level,
      parent: cleanStr(r[0]),
      no: cleanStr(r[1]),
      kode: cleanStr(r[2]),
      nama: cleanStr(r[3]),
      targetAll: targetAll === null ? null : Math.round(targetAll),
      realisasiAll: realisasiAll === null ? null : Math.round(realisasiAll),
      pctAll: num(r[6]),
      realisasi12Lalu: realisasi12Lalu === null ? null : Math.round(realisasi12Lalu),
      target12: target12 === null ? null : Math.round(target12),
      target12Raw: rawT12,
      realisasi12: realisasi12 === null ? null : Math.round(realisasi12),
      pct12: num(r[11]),
    };
  };

  const wilayah = [];
  for (let i = 5; i <= 19; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  const total = mapRow(rows[20], 'TOTAL');
  // Also compute clean totals excluding #N/A for 12/PPLS
  const valid12 = wilayah.filter(w => w.target12 !== null);
  total.target12ValidSum = valid12.reduce((a, b) => a + b.target12, 0);
  total.realisasi12ValidSum = valid12.reduce((a, b) => a + (b.realisasi12 || 0), 0);
  total.excluded12Count = wilayah.length - valid12.length;

  const cendanaAreas = [];
  const cendanaLokasi = [];
  let mode = 'NONE';
  for (let i = 90; i < rows.length; i++) {
    const r = rows[i];
    const c3 = cleanStr(r[3]);
    const up3 = c3.toUpperCase();
    if (up3 === 'NAMA AREA') { mode = 'AREA'; continue; }
    if (up3 === 'LOKASI NF' || up3 === 'NAMA LOKASI') { mode = 'LOKASI'; continue; }
    if (!c3 || up3 === 'TOTAL' || up3 === 'WILAYAH CENDANA PLUS') continue;
    if (mode === 'AREA' && cleanStr(r[1])) cendanaAreas.push(mapRow(r, 'AREA'));
    else if (mode === 'LOKASI' && cleanStr(r[1])) cendanaLokasi.push(mapRow(r, 'LOKASI'));
  }

  // Fallback check if location rows have no header
  if (cendanaLokasi.length === 0) {
    for (let i = 96; i < rows.length; i++) {
      const r = rows[i];
      const c0 = cleanStr(r[0]);
      const c3 = cleanStr(r[3]);
      if (c0.toUpperCase().startsWith('AREA CENDANA') && cleanStr(r[1]) && c3 && c3.toUpperCase() !== 'TOTAL') {
        cendanaLokasi.push(mapRow(r, 'LOKASI'));
      }
    }
  }

  return {
    meta: { file, totalRows: rows.length, totalCols: rows[0].length, errorNACount },
    total,
    wilayah,
    cendanaAreas,
    cendanaLokasi,
  };
}

// ---------- 4. Parse PERHARI ALL ----------
function parsePerhari() {
  const file = 'CLONE_FIKTIF_PERHARI_ALL_2627.csv';
  const rows = readCSV(file);
  const dateCols = [];
  for (let c = 5; c < rows[4].length - 1; c++) {
    const iso = toISO(rows[4][c]);
    if (iso) dateCols.push({ idx: c, iso, label: cleanStr(rows[4][c]), day: cleanStr(rows[3][c]) });
  }

  // Find last active date index across total row (row 21 -> idx 20)
  let lastActiveIdx = 0;
  for (let i = 0; i < dateCols.length; i++) {
    if (intVal(rows[20][dateCols[i].idx]) > 0) lastActiveIdx = i;
  }
  const activeDates = dateCols.slice(0, lastActiveIdx + 1);

  const extractSeries = (r, extra = {}) => ({
    kode: cleanStr(r[2]),
    nama: cleanStr(r[3]),
    ...extra,
    daily: activeDates.map(d => intVal(r[d.idx])),
  });

  const wilayah = [];
  for (let i = 5; i <= 19; i++) wilayah.push(extractSeries(rows[i], { level: 'WILAYAH' }));
  const total = extractSeries(rows[20], { level: 'TOTAL', nama: 'TOTAL NASIONAL' });

  const cendanaAreas = [24, 25, 26, 27].filter(i => rows[i] && cleanStr(rows[i][3]) && cleanStr(rows[i][3]).toUpperCase() !== 'TOTAL')
    .map(i => extractSeries(rows[i], { level: 'AREA', parent: cleanStr(rows[i][0]) }));

  const cendanaLokasi = [];
  for (let i = 33; i < rows.length; i++) {
    const r = rows[i];
    const c3 = cleanStr(r[3]);
    const up3 = c3.toUpperCase();
    if (!c3 || up3 === 'TOTAL' || up3.startsWith('REKAP/HARI') || up3 === 'LOKASI NF' || up3 === 'WILAYAH CENDANA PLUS') continue;
    cendanaLokasi.push(extractSeries(r, { level: 'LOKASI', area: cleanStr(r[0]) }));
  }

  let peakVal = 0;
  let peakDate = '';
  total.daily.forEach((v, i) => {
    if (v > peakVal) { peakVal = v; peakDate = activeDates[i].iso; }
  });

  // Check #REF! occurrences
  let refErrorCount = 0;
  rows.forEach(r => r.forEach(cell => { if (String(cell).includes('#REF!')) refErrorCount++; }));

  return {
    meta: {
      file,
      totalRows: rows.length,
      totalCols: rows[0].length,
      allDateCols: dateCols.length,
      firstDate: dateCols[0].iso,
      lastColDate: dateCols[dateCols.length - 1].iso,
      lastActiveDate: activeDates[activeDates.length - 1].iso,
      peakDate,
      peakVal,
      refErrorCount,
    },
    dates: activeDates.map(d => d.iso),
    total,
    wilayah,
    cendanaAreas,
    cendanaLokasi,
  };
}

// ---------- 5. Parse CEK DASIS perLOK ----------
function parseCekDasis() {
  const file = 'CLONE_FIKTIF_CEK_DASIS_perLOK.csv';
  const rows = readCSV(file);
  const siswa = [];
  let sumFormulaMismatch = 0;

  for (let i = 2; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 19 || !cleanStr(r[5])) continue;
    const biayaFormulir = intVal(r[9]);
    const biayaPaket = intVal(r[10]);
    const biayaDiskon = intVal(r[11]);
    const jmlBiaya = intVal(r[12]);
    const jmlBayar = intVal(r[13]);
    const tagihan = intVal(r[14]);
    if (biayaFormulir + biayaPaket - biayaDiskon !== jmlBiaya) sumFormulaMismatch++;

    const rawJT = cleanStr(r[18]);
    const selisihJT = rawJT === '' ? null : num(rawJT);

    siswa.push([
      toISO(r[0]),                 // 0: tglDaftar
      cleanStr(r[1]),              // 1: kl
      cleanStr(r[2]),              // 2: lok
      cleanStr(r[3]),              // 3: idPaket
      cleanStr(r[4]),              // 4: smtr
      cleanStr(r[5]),              // 5: nomorNF
      cleanStr(r[6]),              // 6: namaSiswa
      cleanStr(r[7]),              // 7: klsNF
      cleanStr(r[8]),              // 8: sekolah
      biayaFormulir,               // 9
      biayaPaket,                  // 10
      biayaDiskon,                 // 11
      jmlBiaya,                    // 12
      jmlBayar,                    // 13
      tagihan,                     // 14
      cleanStr(r[15]),             // 15: typeBayar (LN|AG|FR)
      cleanStr(r[16]) !== '',      // 16: isBatal
      toISO(r[17]),                // 17: terakhirBayar
      selisihJT,                   // 18: selisihJT (<0 jatuh tempo)
    ]);
  }

  return {
    meta: {
      file,
      row1Summary: cleanStr(rows[0][8]),
      totalRows: rows.length,
      totalCols: rows[0].length,
      studentCount: siswa.length,
      sumFormulaMismatch,
      fields: ['tglDaftar', 'kl', 'lok', 'idPaket', 'smtr', 'nomorNF', 'namaSiswa', 'klsNF', 'sekolah', 'biayaFormulir', 'biayaPaket', 'biayaDiskon', 'jmlBiaya', 'jmlBayar', 'tagihan', 'typeBayar', 'isBatal', 'terakhirBayar', 'selisihJT'],
    },
    rows: siswa,
  };
}

function parseSebarBrosur() {
  const file = 'CLONE_FIKTIF_SEBAR_BROSUR_2627.csv';
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return null;
  const rows = readCSV(file);
  const byCampaign = {};
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 8 || !cleanStr(r[0]) || !cleanStr(r[2])) continue;
    const kamp = cleanStr(r[0]);
    if (!byCampaign[kamp]) byCampaign[kamp] = [];
    byCampaign[kamp].push({
      area: cleanStr(r[1]),
      kode: cleanStr(r[2]),
      nama: cleanStr(r[3]),
      diterima: intVal(r[4]),
      disebar: intVal(r[5]),
      petugas: intVal(r[6]),
      sisa: intVal(r[7]),
    });
  }
  const campaigns = Object.keys(byCampaign).map(name => {
    const locations = byCampaign[name];
    return {
      name,
      diterima: locations.reduce((a, b) => a + b.diterima, 0),
      disebar: locations.reduce((a, b) => a + b.disebar, 0),
      petugas: locations.reduce((a, b) => a + b.petugas, 0),
      sisa: locations.reduce((a, b) => a + b.sisa, 0),
      locations,
    };
  });
  return { meta: { file, campaignCount: campaigns.length }, campaigns };
}

const allSmt = parseAllSmt();
const smt1 = parseSmt('CLONE_FIKTIF_SMT_1_2627.csv');
const smt2 = parseSmt('CLONE_FIKTIF_SMT_2_2627.csv');
const capaianTarget = parseCapaianTarget();
const perhari = parsePerhari();
const cekDasis = parseCekDasis();
const sebarBrosur = parseSebarBrosur();

// Build Data Quality / Reconciliation report directly from parsed data
const cekLocNamesByCode = {};
cekDasis.rows.forEach(r => {
  if (!cekLocNamesByCode[r[1]]) cekLocNamesByCode[r[1]] = new Set();
  cekLocNamesByCode[r[1]].add(r[2]);
});
const allLocNamesByCode = {};
allSmt.cendanaLocations.forEach(l => { allLocNamesByCode[l.kode] = l.nama; });
allLocNamesByCode[allSmt.smaitOutsideTotal.kode] = allSmt.smaitOutsideTotal.nama;

const codeMismatches = [];
Object.keys(allLocNamesByCode).forEach(code => {
  const cekSet = cekLocNamesByCode[code];
  if (!cekSet) return;
  const allName = allLocNamesByCode[code].toUpperCase();
  cekSet.forEach(cn => {
    if (cn.toUpperCase() !== allName) {
      codeMismatches.push({ kode: code, namaAllSmt: allLocNamesByCode[code], namaCekDasis: cn });
    }
  });
});

const cekActive = cekDasis.rows.filter(r => !r[16]);
const cekBatal = cekDasis.rows.filter(r => r[16]);

const dataQuality = {
  reconciliation: [
    { sumber: 'ALL SMT (CLONE_FIKTIF_WIL_CENDANA_PLUS_DASIS_TA_26_27.csv)', cakupan: 'Nasional (LN+AG)', jumlah: allSmt.total.ta2627, catatan: 'Baseline rekap utama' },
    { sumber: 'SMT 1 + SMT 2 (Gabungan)', cakupan: 'Nasional (LN+AG)', jumlah: smt1.total.ta2627 + smt2.total.ta2627, catatan: `SMT 1 (${smt1.total.ta2627.toLocaleString('id-ID')}) + SMT 2 (${smt2.total.ta2627.toLocaleString('id-ID')}); selisih ${(smt1.total.ta2627 + smt2.total.ta2627 - allSmt.total.ta2627).toLocaleString('id-ID')}` },
    { sumber: 'PERHARI ALL 2627', cakupan: 'Kumulatif s.d. ' + perhari.meta.lastActiveDate, jumlah: perhari.total.daily.reduce((a, b) => a + b, 0), catatan: `Selisih ${(perhari.total.daily.reduce((a, b) => a + b, 0) - allSmt.total.ta2627).toLocaleString('id-ID')} terhadap ALL SMT` },
    { sumber: 'Capaian Target (Organik)', cakupan: 'Khusus lokasi organik', jumlah: capaianTarget.total.realisasiAll, catatan: 'Tidak mencakup unit kerjasama/mitra' },
    { sumber: 'CEK DASIS perLOK (Aktif)', cakupan: 'WILAYAH CENDANA PLUS', jumlah: cekActive.length, catatan: `Total baris: ${cekDasis.rows.length} (termasuk ${cekBatal.length} batal); ALL SMT CENDANA PLUS: ${allSmt.cendanaGrandTotal.ta2627}` },
  ],
  issues: [
    {
      severity: 'Tinggi',
      kategori: 'Sinkronisasi Lintas File',
      judul: 'Total nasional berbeda antar file CSV',
      detail: `ALL SMT = ${allSmt.total.ta2627.toLocaleString('id-ID')}, SMT 1 + SMT 2 = ${(smt1.total.ta2627 + smt2.total.ta2627).toLocaleString('id-ID')}, PERHARI kumulatif = ${perhari.total.daily.reduce((a, b) => a + b, 0).toLocaleString('id-ID')}. Pada dataset fiktif, tiap file diacak independen; saat data produksi digunakan, ETL wajib memberi peringatan jika selisih > 0.`,
    },
    ...codeMismatches.map(m => ({
      severity: 'Tinggi',
      kategori: 'Konsistensi Master Kode',
      judul: `Nama berbeda untuk kode ${m.kode}`,
      detail: `Di ALL SMT tertulis "${m.namaAllSmt}", sedangkan di CEK DASIS perLOK tertulis "${m.namaCekDasis}". Relasi dashboard menggunakan kode (${m.kode}) sebagai kunci utama, bukan nama teks.`,
    })),
    {
      severity: 'Sedang',
      kategori: 'Audit Nominal',
      judul: `${cekDasis.meta.sumFormulaMismatch} baris memiliki selisih hitung biaya`,
      detail: 'Terdapat baris di CEK DASIS perLOK dengan (Biaya Formulir + Biaya Paket - Biaya Diskon) tidak sama persis dengan kolom JML BIAYA.',
    },
    {
      severity: 'Sedang',
      kategori: 'Error Formula Sumber',
      judul: `Error spreadsheet terdeteksi (#N/A: ${capaianTarget.meta.errorNACount}, #REF!: ${perhari.meta.refErrorCount})`,
      detail: 'Semua nilai #N/A, #DIV/0!, dan #REF! dinormalisasi menjadi NULL dan dihitung ulang secara aman tanpa menampilkan error mentah di UI.',
    },
    {
      severity: 'Rendah',
      kategori: 'Struktur Baris Unit Mitra',
      judul: `Kode ${allSmt.smaitOutsideTotal.kode} (${allSmt.smaitOutsideTotal.nama}) berada di luar total wilayah`,
      detail: `Unit ini mencatat ${allSmt.smaitOutsideTotal.ta2627} siswa di baris 54 ALL SMT dan tidak termasuk dalam baris total 52 WILAYAH CENDANA PLUS (${allSmt.cendanaGrandTotal.ta2627}).`,
    },
  ],
};

const payload = {
  generatedAt: new Date().toISOString(),
  codes: CODES,
  allSmt,
  smt1,
  smt2,
  capaianTarget,
  perhari,
  cekDasis,
  sebarBrosur,
  dataQuality,
};

const jsPath = path.join(OUT_DIR, 'data.js');
fs.writeFileSync(jsPath, 'window.DASIS_DATA = ' + JSON.stringify(payload) + ';\n', 'utf8');
const kb = (fs.statSync(jsPath).size / 1024).toFixed(1);
console.log(`Built ${jsPath} (${kb} KB)`);
console.log('Summary:', {
  allSmtTotal: allSmt.total.ta2627,
  smt1Total: smt1.total.ta2627,
  smt2Total: smt2.total.ta2627,
  capaianTotal: capaianTarget.total.realisasiAll,
  perhariDates: perhari.dates.length,
  perhariCum: perhari.total.daily.reduce((a, b) => a + b, 0),
  cekRows: cekDasis.rows.length,
  codeMismatches,
  sumFormulaMismatch: cekDasis.meta.sumFormulaMismatch,
});
