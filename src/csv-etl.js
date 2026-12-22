const fs = require('fs');
const path = require('path');

const CODES = ['V', 'H', 'E', 'F', 'G', 'P', 'B', 'C', 'D', 'K', 'A', 'S', 'U', 'T', 'R', 'Q'];

function parseCSV(text) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < cleanText.length; i++) {
    const c = cleanText[i];
    if (inQ) {
      if (c === '"') {
        if (cleanText[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\r') { if (cleanText[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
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
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

function detectCsvType(rows, fileName = '') {
  const cols0 = rows[0] ? rows[0].length : 0;
  const r1 = rows[1] ? rows[1].map(c => cleanStr(c).toUpperCase()) : [];
  const upName = String(fileName || '').toUpperCase();

  if (r1.includes('NOMOR NF') && r1.includes('NAMA SISWA NF') && cols0 >= 19) return 'cekDasis';
  if (rows[0] && cleanStr(rows[0][0]).toUpperCase() === 'KAMPANYE' && cleanStr(rows[0][2]).toUpperCase() === 'KODE_LOKASI') return 'sebarBrosur';
  if (cols0 >= 200 && rows[4] && rows[4].some(c => /^\d{2}\/\d{2}\/\d{4}$/.test(cleanStr(c)))) return 'perhari';
  if (cols0 >= 10 && cols0 <= 15 && rows[0] && rows[0].some(c => cleanStr(c).toUpperCase().includes('TARGET ALL'))) return 'capaianTarget';
  if (cols0 >= 95 && cols0 <= 115) {
    if (upName.includes('SMT 2') || upName.includes('SMT_2') || cleanStr(rows[0][1]) === '2') return 'smt2';
    return 'smt1';
  }
  if (cols0 >= 80 && cols0 <= 90) return 'allSmt';
  return null;
}

function parseAllSmtRows(rows, file = 'ALL_SMT.csv') {
  const mapRow = (r, level, parentCode = '') => {
    const b26 = {};
    const b25 = {};
    CODES.forEach((c, i) => {
      b26[c] = intVal(r[31 + i]);
      b25[c] = intVal(r[49 + i]);
    });
    return {
      level, parentCode,
      jmlArea: intVal(r[0]), no: cleanStr(r[1]), kode: cleanStr(r[2]), nama: cleanStr(r[3]),
      jmlLok: r[4] === '' ? null : intVal(r[4]), rataan: num(r[5]),
      ta2627: intVal(r[6]), ta2526: intVal(r[7]), selisihYoY: intVal(r[8]), pctYoY: num(r[9]),
      akhirTaLalu: intVal(r[10]), selisihAkhir: intVal(r[11]), pctAkhir: num(r[12]),
      target: r[13] === '' ? null : intVal(r[13]), selisihTarget: r[14] === '' ? null : intVal(r[14]), pctTarget: num(r[15]),
      tglAkhir: toISO(r[16]), tglAkhirRaw: cleanStr(r[16]), selisihHari: r[17] === '' ? null : intVal(r[17]),
      batal: intVal(r[18]), pctBatal: num(r[19]), formSaja: intVal(r[20]),
      angs: intVal(r[21]), pctAngs: num(r[22]), jTempo: intVal(r[23]), pctJT: num(r[24]),
      blmJT: intVal(r[25]), pctBlmJT: num(r[26]), lunas: intVal(r[27]), pctLunas: num(r[28]),
      lnAg: intVal(r[29]), lnAgForm: intVal(r[30]), b26, b25,
    };
  };

  const wilayah = [];
  for (let i = 5; i <= 19 && i < rows.length; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  const total = mapRow(rows[20], 'TOTAL');
  total.nama = 'JUMLAH';

  const cendanaAreas = [26, 27, 28].filter(i => rows[i]).map(i => mapRow(rows[i], 'AREA', '961'));
  const cendanaAreasTotal = rows[29] ? mapRow(rows[29], 'TOTAL', '961') : null;

  const cendanaLocations = [
    ...[32, 33, 34, 35].filter(i => rows[i]).map(i => ({ ...mapRow(rows[i], 'LOKASI', '962'), areaNama: cleanStr(rows[i][0]) })),
    ...[38, 39, 40].filter(i => rows[i]).map(i => ({ ...mapRow(rows[i], 'LOKASI', '963'), areaNama: cleanStr(rows[i][0]) })),
    ...[43, 44, 45].filter(i => rows[i]).map(i => ({ ...mapRow(rows[i], 'LOKASI', '964'), areaNama: cleanStr(rows[i][0]) })),
    ...(rows[48] ? [{ ...mapRow(rows[48], 'UNIT_MITRA', '961'), areaNama: cleanStr(rows[48][0]) }] : []),
  ];
  const smaitOutsideTotal = rows[53] ? { ...mapRow(rows[53], 'UNIT_MITRA', '964'), areaNama: cleanStr(rows[53][0]), outsideTotal: true } : null;

  return {
    meta: { file, snapshotDate: '2026-12-19', snapshotLabel: cleanStr(rows[2]?.[3]) || 'Sabtu, 19 Desember 2026', updateTime: cleanStr(rows[0]?.[3]) || '16.19 WIB', totalRows: rows.length, totalCols: rows[0].length },
    total, wilayah, cendanaAreas, cendanaAreasTotal, cendanaLocations,
    cendanaGrandTotal: rows[51] ? mapRow(rows[51], 'TOTAL', '961') : total,
    smaitOutsideTotal,
  };
}

function parseSmtRows(rows, file = 'SMT.csv') {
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
      level, parentName,
      jmlArea: r[0] === '' ? null : intVal(r[0]), no: cleanStr(r[1]), kode: cleanStr(r[2]), nama: cleanStr(r[3]),
      jmlLok: r[5] === '' ? null : intVal(r[5]), rataan: num(r[6]),
      ta2627: intVal(r[7]), ta2526: intVal(r[8]), selisihYoY: intVal(r[9]), pctYoY: num(r[10]),
      akhirTaLalu: intVal(r[11]), selisihAkhir: intVal(r[12]), pctAkhir: num(r[13]),
      target: r[14] === '' ? null : intVal(r[14]), selisihTarget: r[15] === '' ? null : intVal(r[15]), pctTarget: num(r[16]),
      tglAkhir: toISO(r[17]), tglAkhirRaw: cleanStr(r[17]), selisihHari: r[18] === '' ? null : intVal(r[18]),
      batal: intVal(r[19]), pctBatal: num(r[20]), formSaja: intVal(r[21]),
      angs: intVal(r[22]), pctAngs: num(r[23]), jTempo: intVal(r[24]), pctJT: num(r[25]),
      blmJT: intVal(r[26]), pctBlmJT: num(r[27]), lunas: intVal(r[28]), pctLunas: num(r[29]),
      lnAg: intVal(r[30]), lnAgForm: intVal(r[31]), b26, b25, b25End,
    };
  };

  const wilayah = [];
  for (let i = 5; i <= 19 && i < rows.length; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  const total = mapRow(rows[20], 'TOTAL');
  total.nama = 'JUMLAH';

  return {
    meta: { file, snapshotDate: '2026-12-19', baseDate: cleanStr(rows[1]?.[3]), totalRows: rows.length, totalCols: rows[0].length },
    total, wilayah,
  };
}

function parseCapaianTargetRows(rows, file = 'Capaian_Target.csv') {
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
      level, parent: cleanStr(r[0]), no: cleanStr(r[1]), kode: cleanStr(r[2]), nama: cleanStr(r[3]),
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
  for (let i = 5; i <= 19 && i < rows.length; i++) wilayah.push(mapRow(rows[i], 'WILAYAH'));
  const total = mapRow(rows[20], 'TOTAL');
  const valid12 = wilayah.filter(w => w.target12 !== null);
  total.target12ValidSum = valid12.reduce((a, b) => a + b.target12, 0);
  total.realisasi12ValidSum = valid12.reduce((a, b) => a + (b.realisasi12 || 0), 0);
  total.excluded12Count = wilayah.length - valid12.length;

  const cendanaAreas = [];
  let mode = 'NONE';
  for (let i = 90; i < rows.length; i++) {
    const r = rows[i];
    const c3 = cleanStr(r[3]);
    const up3 = c3.toUpperCase();
    if (up3 === 'NAMA AREA') { mode = 'AREA'; continue; }
    if (up3 === 'LOKASI NF' || up3 === 'NAMA LOKASI') { mode = 'LOKASI'; continue; }
    if (!c3 || up3 === 'TOTAL' || up3.startsWith('WILAYAH ')) continue;
    if (mode === 'AREA' && cleanStr(r[1])) cendanaAreas.push(mapRow(r, 'AREA'));
  }

  return { meta: { file, totalRows: rows.length, totalCols: rows[0].length, errorNACount }, total, wilayah, cendanaAreas };
}

function parsePerhariRows(rows, file = 'PERHARI_ALL.csv') {
  const dateCols = [];
  for (let c = 5; c < rows[4].length - 1; c++) {
    const iso = toISO(rows[4][c]);
    if (iso) dateCols.push({ idx: c, iso, label: cleanStr(rows[4][c]) });
  }
  let lastActiveIdx = 0;
  for (let i = 0; i < dateCols.length; i++) {
    if (intVal(rows[20][dateCols[i].idx]) > 0) lastActiveIdx = i;
  }
  const activeDates = dateCols.slice(0, lastActiveIdx + 1);
  const extractSeries = (r, extra = {}) => ({
    kode: cleanStr(r[2]), nama: cleanStr(r[3]), ...extra,
    daily: activeDates.map(d => intVal(r[d.idx])),
  });

  const wilayah = [];
  for (let i = 5; i <= 19 && i < rows.length; i++) wilayah.push(extractSeries(rows[i], { level: 'WILAYAH' }));
  const total = extractSeries(rows[20], { level: 'TOTAL', nama: 'TOTAL NASIONAL' });
  const cendanaAreas = [24, 25, 26, 27].filter(i => rows[i] && cleanStr(rows[i][3]) && cleanStr(rows[i][3]).toUpperCase() !== 'TOTAL')
    .map(i => extractSeries(rows[i], { level: 'AREA', parent: cleanStr(rows[i][0]) }));

  const cendanaLokasi = [];
  for (let i = 33; i < rows.length; i++) {
    const r = rows[i];
    const c3 = cleanStr(r[3]);
    const up3 = c3.toUpperCase();
    if (!c3 || up3 === 'TOTAL' || up3.startsWith('REKAP/HARI') || up3 === 'LOKASI NF' || up3.startsWith('WILAYAH ')) continue;
    cendanaLokasi.push(extractSeries(r, { level: 'LOKASI', area: cleanStr(r[0]) }));
  }

  let refErrorCount = 0;
  rows.forEach(r => r.forEach(cell => { if (String(cell).includes('#REF!')) refErrorCount++; }));

  return {
    meta: { file, totalRows: rows.length, totalCols: rows[0].length, lastActiveDate: activeDates[activeDates.length - 1]?.iso || '', refErrorCount },
    dates: activeDates.map(d => d.iso),
    total, wilayah, cendanaAreas, cendanaLokasi,
  };
}

function parseCekDasisRows(rows, file = 'CEK_DASIS.csv') {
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
    siswa.push([
      toISO(r[0]), cleanStr(r[1]), cleanStr(r[2]), cleanStr(r[3]), cleanStr(r[4]),
      cleanStr(r[5]), cleanStr(r[6]), cleanStr(r[7]), cleanStr(r[8]),
      biayaFormulir, biayaPaket, biayaDiskon, jmlBiaya, jmlBayar, tagihan,
      cleanStr(r[15]), cleanStr(r[16]) !== '', toISO(r[17]), rawJT === '' ? null : num(rawJT),
    ]);
  }
  return {
    meta: { file, row1Summary: cleanStr(rows[0]?.[8]), totalRows: rows.length, totalCols: rows[0]?.length || 19, studentCount: siswa.length, sumFormulaMismatch },
    rows: siswa,
  };
}

function parseSebarBrosurRows(rows, file = 'SEBAR_BROSUR.csv') {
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

function parseByType(type, csvText, fileName) {
  const rows = parseCSV(csvText);
  if (rows.length < 3) throw new Error('File CSV kosong atau terlalu pendek.');
  const detected = type && type !== 'auto' ? type : detectCsvType(rows, fileName);
  if (!detected) throw new Error('Format CSV tidak dikenali. Pilih jenis file secara manual atau pastikan struktur header sesuai.');

  let parsed = null;
  let rowCount = 0;
  if (detected === 'allSmt') { parsed = parseAllSmtRows(rows, fileName); rowCount = parsed.wilayah.length; }
  else if (detected === 'smt1') { parsed = parseSmtRows(rows, fileName); rowCount = parsed.wilayah.length; }
  else if (detected === 'smt2') { parsed = parseSmtRows(rows, fileName); rowCount = parsed.wilayah.length; }
  else if (detected === 'capaianTarget') { parsed = parseCapaianTargetRows(rows, fileName); rowCount = parsed.wilayah.length; }
  else if (detected === 'perhari') { parsed = parsePerhariRows(rows, fileName); rowCount = parsed.dates.length; }
  else if (detected === 'cekDasis') { parsed = parseCekDasisRows(rows, fileName); rowCount = parsed.rows.length; }
  else if (detected === 'sebarBrosur') { parsed = parseSebarBrosurRows(rows, fileName); rowCount = parsed.campaigns.reduce((a, c) => a + c.locations.length, 0); }
  else throw new Error('Jenis dataset tidak didukung: ' + detected);

  return { key: detected, parsed, rowCount };
}

function buildDataQuality(ds) {
  const { allSmt, smt1, smt2, capaianTarget, perhari, cekDasis } = ds;
  if (!allSmt || !smt1 || !smt2 || !capaianTarget || !perhari || !cekDasis) {
    return { reconciliation: [], issues: [] };
  }

  const cekLocNamesByCode = {};
  cekDasis.rows.forEach(r => {
    if (!cekLocNamesByCode[r[1]]) cekLocNamesByCode[r[1]] = new Set();
    cekLocNamesByCode[r[1]].add(r[2]);
  });
  const allLocNamesByCode = {};
  (allSmt.cendanaLocations || []).forEach(l => { allLocNamesByCode[l.kode] = l.nama; });
  if (allSmt.smaitOutsideTotal) allLocNamesByCode[allSmt.smaitOutsideTotal.kode] = allSmt.smaitOutsideTotal.nama;

  const codeMismatches = [];
  Object.keys(allLocNamesByCode).forEach(code => {
    const cekSet = cekLocNamesByCode[code];
    if (!cekSet) return;
    const allName = allLocNamesByCode[code].toUpperCase();
    cekSet.forEach(cn => {
      if (cn.toUpperCase() !== allName) codeMismatches.push({ kode: code, namaAllSmt: allLocNamesByCode[code], namaCekDasis: cn });
    });
  });

  const cekActive = cekDasis.rows.filter(r => !r[16]);
  const cekBatal = cekDasis.rows.filter(r => r[16]);
  const perhariSum = perhari.total.daily.reduce((a, b) => a + b, 0);

  return {
    reconciliation: [
      { sumber: `ALL SMT (${allSmt.meta.file})`, cakupan: 'Nasional (LN+AG)', jumlah: allSmt.total.ta2627, catatan: 'Baseline rekap utama' },
      { sumber: 'SMT 1 + SMT 2 (Gabungan)', cakupan: 'Nasional (LN+AG)', jumlah: smt1.total.ta2627 + smt2.total.ta2627, catatan: `SMT 1 (${smt1.total.ta2627.toLocaleString('id-ID')}) + SMT 2 (${smt2.total.ta2627.toLocaleString('id-ID')}); selisih ${(smt1.total.ta2627 + smt2.total.ta2627 - allSmt.total.ta2627).toLocaleString('id-ID')}` },
      { sumber: `PERHARI (${perhari.meta.file})`, cakupan: 'Kumulatif s.d. ' + perhari.meta.lastActiveDate, jumlah: perhariSum, catatan: `Selisih ${(perhariSum - allSmt.total.ta2627).toLocaleString('id-ID')} terhadap ALL SMT` },
      { sumber: 'Capaian Target (Organik)', cakupan: 'Khusus lokasi organik', jumlah: capaianTarget.total.realisasiAll, catatan: 'Tidak mencakup unit kerjasama/mitra' },
      { sumber: 'CEK DASIS perLOK (Aktif)', cakupan: 'WILAYAH CENDANA PLUS', jumlah: cekActive.length, catatan: `Total baris: ${cekDasis.rows.length} (${cekBatal.length} batal); ALL SMT: ${allSmt.cendanaGrandTotal?.ta2627 ?? '-'}` },
    ],
    issues: [
      {
        severity: 'Tinggi',
        kategori: 'Sinkronisasi Lintas File',
        judul: 'Total nasional berbeda antar file CSV',
        detail: `ALL SMT = ${allSmt.total.ta2627.toLocaleString('id-ID')}, SMT 1 + SMT 2 = ${(smt1.total.ta2627 + smt2.total.ta2627).toLocaleString('id-ID')}, PERHARI kumulatif = ${perhariSum.toLocaleString('id-ID')}.`,
      },
      ...codeMismatches.map(m => ({
        severity: 'Tinggi',
        kategori: 'Konsistensi Master Kode',
        judul: `Nama berbeda untuk kode ${m.kode}`,
        detail: `Di ALL SMT tertulis "${m.namaAllSmt}", sedangkan di CEK DASIS perLOK tertulis "${m.namaCekDasis}".`,
      })),
      {
        severity: 'Sedang',
        kategori: 'Audit Nominal',
        judul: `${cekDasis.meta.sumFormulaMismatch} baris memiliki selisih hitung biaya`,
        detail: 'Terdapat baris dengan (Biaya Formulir + Biaya Paket - Biaya Diskon) tidak sama persis dengan kolom JML BIAYA.',
      },
      {
        severity: 'Sedang',
        kategori: 'Error Formula Sumber',
        judul: `Error spreadsheet terdeteksi (#N/A: ${capaianTarget.meta.errorNACount}, #REF!: ${perhari.meta.refErrorCount})`,
        detail: 'Nilai #N/A, #DIV/0!, dan #REF! dinormalisasi menjadi NULL dan dihitung ulang secara aman.',
      },
      ...(allSmt.smaitOutsideTotal ? [{
        severity: 'Rendah',
        kategori: 'Struktur Baris Unit Mitra',
        judul: `Kode ${allSmt.smaitOutsideTotal.kode} (${allSmt.smaitOutsideTotal.nama}) berada di luar total wilayah`,
        detail: `Unit ini mencatat ${allSmt.smaitOutsideTotal.ta2627} siswa di baris 54 ALL SMT.`,
      }] : []),
    ],
  };
}

function seedDatasetsFromRoot(db, rootDir) {
  const existing = db.getAllDatasets().data;
  const seedFiles = [
    ['allSmt', 'CLONE_FIKTIF_WIL_CENDANA_PLUS_DASIS_TA_26_27.csv'],
    ['smt1', 'CLONE_FIKTIF_SMT_1_2627.csv'],
    ['smt2', 'CLONE_FIKTIF_SMT_2_2627.csv'],
    ['capaianTarget', 'CLONE_FIKTIF_Capaian_Target.csv'],
    ['perhari', 'CLONE_FIKTIF_PERHARI_ALL_2627.csv'],
    ['cekDasis', 'CLONE_FIKTIF_CEK_DASIS_perLOK.csv'],
    ['sebarBrosur', 'CLONE_FIKTIF_SEBAR_BROSUR_2627.csv'],
  ];

  let seeded = 0;
  for (const [key, fileName] of seedFiles) {
    if (existing[key]) continue;
    const p = path.join(rootDir, fileName);
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p, 'utf8');
    const { parsed, rowCount } = parseByType(key, raw, fileName);
    db.upsertDataset(key, fileName, parsed, rowCount, 'system_seed');
    seeded++;
  }
  if (seeded > 0) console.log(`[ETL] ${seeded} dataset awal dimuat ke database (${db.getMode()}).`);
}

module.exports = {
  CODES,
  parseCSV,
  detectCsvType,
  parseByType,
  buildDataQuality,
  seedDatasetsFromRoot,
};
