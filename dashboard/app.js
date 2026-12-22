(function () {
  let DATA = window.DASIS_DATA;
  const CHARTS = window.DASIS_CHARTS;

  const STORAGE_LABELS_KEY = 'dasis_kode_labels_v1';
  const SERIES_COLORS = ['#0E6B5E', '#2E6F9E', '#B86B11', '#7A4B94', '#B43F4B'];

  const state = {
    serverMode: Boolean(window.DASIS_SERVER_MODE),
    user: null,
    dbMode: 'static',
    uploadLogs: [],
    auditLogs: [],
    users: [],
    uploadType: 'auto',
    uploadBusy: false,
    route: 'overview',
    semester: 'ALL', // 'ALL' | '1' | '2'
    wilayahFilter: 'ALL', // 'ALL' or kode wilayah
    hideEmptyCodes: true,
    hierSort: { key: 'pctTarget', dir: 'desc' },
    hierExpanded: { '961': true, '962': true },
    hierSearch: '',
    targetScope: 'NASIONAL', // 'NASIONAL' | 'CENDANA'
    dailyMode: 'cumulative', // 'cumulative' | 'daily'
    dailyRange: 'ALL', // '30' | '90' | '180' | 'ALL'
    dailyGroup: 'WILAYAH', // 'WILAYAH' | 'CENDANA_AREA' | 'CENDANA_LOK'
    dailySelected: ['TOTAL'],
    financeIncludeBatal: false,
    financeLok: 'ALL',
    cohortLok: 'ALL',
    cohortSmtr: 'ALL',
    cohortIncludeBatal: false,
    cohortSort: { key: 'total', dir: 'desc' },
    forecastWindow: 30,
    forecastDays: 218,
    forecastSort: { key: 'projPct', dir: 'asc' },
    schoolLok: 'ALL',
    schoolSmtr: 'ALL',
    schoolIncludeBatal: false,
    schoolSearch: '',
    schoolSort: { key: 'count', dir: 'desc' },
    pkgSort: { key: 'count', dir: 'desc' },
    brosurCampaign: 'ALL',
    brosurSort: { key: 'pctSebar', dir: 'desc' },
    stuSearch: '',
    stuLok: 'ALL',
    stuSmtr: 'ALL',
    stuKls: 'ALL',
    stuType: 'ALL',
    stuBatal: 'AKTIF', // 'AKTIF' | 'BATAL' | 'SEMUA'
    stuJT: 'ALL', // 'ALL' | 'OVERDUE' | 'BLM_JT'
    stuCohort: 'ALL', // 'ALL' | 'NEW' | 'RETAINED' | 'REACTIVATED'
    stuMaskPII: false,
    stuSort: { key: 'tglDaftar', dir: 'desc' },
    stuPage: 1,
    stuPageSize: 25,
    kodeLabels: loadKodeLabels(),
    uploadHistory: [],
    uploadPreview: null,
  };

  function loadKodeLabels() {
    try {
      const raw = localStorage.getItem(STORAGE_LABELS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {};
  }

  function saveKodeLabels() {
    try {
      localStorage.setItem(STORAGE_LABELS_KEY, JSON.stringify(state.kodeLabels));
    } catch (_) {}
  }

  // Formatters (Indonesian locale, no em dashes)
  const fmtInt = (n) => (n === null || n === undefined || Number.isNaN(n)) ? 'N/A' : Math.round(n).toLocaleString('id-ID');
  const fmtDec = (n, d = 2) => (n === null || n === undefined || Number.isNaN(n)) ? 'N/A' : Number(n).toFixed(d).replace('.', ',');
  const fmtPct = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n)) ? 'N/A' : Number(n).toFixed(d).replace('.', ',') + '%';
  const fmtRp = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
  const fmtDateID = (iso) => {
    if (!iso) return '-';
    const p = iso.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const signedInt = (n) => (n > 0 ? '+' : '') + fmtInt(n);
  const kodeLabel = (c) => state.kodeLabels[c] ? `${c} (${state.kodeLabels[c]})` : c;

  function maskName(name) {
    if (!state.stuMaskPII) return name;
    return String(name || '').split(' ').map(w => w.length <= 2 ? w : w[0] + '*'.repeat(Math.min(4, w.length - 1))).join(' ');
  }

  function targetBadgeClass(pct) {
    if (pct === null || pct === undefined || Number.isNaN(pct)) return 'badge-neutral';
    if (pct >= 85) return 'badge-success';
    if (pct >= 70) return 'badge-accent';
    return 'badge-danger';
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('visible'), 2600);
  }

  function getDataset() {
    if (state.semester === '1') return DATA.smt1;
    if (state.semester === '2') return DATA.smt2;
    return DATA.allSmt;
  }

  function getActiveSummary() {
    const ds = getDataset();
    if (state.wilayahFilter === 'ALL') return ds.total;
    return ds.wilayah.find(w => w.kode === state.wilayahFilter) || ds.total;
  }

  function classifyCohort(nomorNF) {
    const parts = String(nomorNF || '').split('-');
    const yy = parseInt(parts[1], 10);
    if (Number.isNaN(yy)) return { cohort: 'NEW', cohortLabel: 'Baru Daftar', cohortYear: 2026, yy: 26 };
    if (yy >= 26) return { cohort: 'NEW', cohortLabel: 'Baru Daftar', cohortYear: 2000 + yy, yy };
    if (yy === 25) return { cohort: 'RETAINED', cohortLabel: 'Daftar Ulang (Retained)', cohortYear: 2025, yy };
    return { cohort: 'REACTIVATED', cohortLabel: 'Reactivated (Angkatan <= 24)', cohortYear: 2000 + yy, yy };
  }

  function cohortBadgeHTML(cohort) {
    if (cohort === 'NEW') return '<span class="badge badge-accent">Baru</span>';
    if (cohort === 'RETAINED') return '<span class="badge badge-success">Retained</span>';
    return '<span class="badge badge-warning">Reactivated</span>';
  }

  function getStudentObjects() {
    return DATA.cekDasis.rows.map((r, idx) => {
      const c = classifyCohort(r[5]);
      return {
        idx,
        tglDaftar: r[0], kl: r[1], lok: r[2], idPaket: r[3], smtr: r[4],
        nomorNF: r[5], namaSiswa: r[6], klsNF: r[7], sekolah: r[8],
        biayaFormulir: r[9], biayaPaket: r[10], biayaDiskon: r[11],
        jmlBiaya: r[12], jmlBayar: r[13], tagihan: r[14],
        typeBayar: r[15], isBatal: r[16], terakhirBayar: r[17], selisihJT: r[18],
        ...c,
      };
    });
  }

  function getFocusInfo() {
    const code = (DATA && DATA.allSmt && DATA.allSmt.cendanaAreas && DATA.allSmt.cendanaAreas[0] && DATA.allSmt.cendanaAreas[0].parentCode) || '961';
    const w = DATA && DATA.allSmt && DATA.allSmt.wilayah && DATA.allSmt.wilayah.find(x => x.kode === code);
    const name = w ? w.nama : (DATA && DATA.allSmt && DATA.allSmt.cendanaGrandTotal ? DATA.allSmt.cendanaGrandTotal.nama : 'WILAYAH FOKUS');
    const firstArea = (DATA && DATA.allSmt && DATA.allSmt.cendanaAreas && DATA.allSmt.cendanaAreas[0] && DATA.allSmt.cendanaAreas[0].kode) || '';
    return { code, name, firstArea };
  }

  function populateGlobalFilters() {
    const sel = document.getElementById('globalWilayahFilter');
    if (!sel || !DATA || !DATA.allSmt) return;
    const f = getFocusInfo();
    if (state.hierExpanded[f.code] === undefined) state.hierExpanded[f.code] = true;
    if (f.firstArea && state.hierExpanded[f.firstArea] === undefined) state.hierExpanded[f.firstArea] = true;
    const focusEl = document.getElementById('sidebarFocusInfo');
    if (focusEl) focusEl.textContent = `Wilayah fokus: ${f.name} (${f.code})`;
    const isScoped = state.user && state.user.role === 'kepala_wilayah' && state.user.wilayahKode;
    if (isScoped) {
      state.wilayahFilter = state.user.wilayahKode;
      sel.innerHTML = DATA.allSmt.wilayah.map(w => `<option value="${esc(w.kode)}">${esc(w.kode)} - ${esc(w.nama)}</option>`).join('');
      sel.value = state.user.wilayahKode;
      sel.disabled = true;
    } else {
      const prev = state.wilayahFilter;
      const opts = [`<option value="ALL">Semua Wilayah (${DATA.allSmt.wilayah.length})</option>`]
        .concat(DATA.allSmt.wilayah.map(w => `<option value="${esc(w.kode)}">${esc(w.kode)} - ${esc(w.nama)}</option>`));
      sel.innerHTML = opts.join('');
      sel.value = prev;
      sel.disabled = false;
    }
    const badge = document.getElementById('navIssueCount');
    if (badge) badge.textContent = String(DATA.dataQuality.issues.length);
    const wilBadge = document.getElementById('navWilCount');
    if (wilBadge) wilBadge.textContent = String(DATA.allSmt.wilayah.length);
    const stuBadge = document.getElementById('navStudentCount');
    if (stuBadge && DATA.cekDasis && DATA.cekDasis.rows) {
      const act = DATA.cekDasis.rows.filter(r => !r[16]).length;
      stuBadge.textContent = fmtInt(act);
    }
  }

  const TITLES = {
    overview: 'Ringkasan Eksekutif',
    hierarchy: 'Wilayah, Area & Lokasi',
    target: 'Capaian Target Organik',
    daily: 'Tren Pendaftaran Harian',
    forecast: 'Proyeksi Pencapaian Target',
    finance: 'Keuangan & Piutang',
    cohort: 'Retensi & Kohort Siswa',
    schools: 'Sekolah Asal & Paket Belajar',
    brosur: 'Kegiatan Sebar Brosur (Sebro)',
    students: 'Data Siswa Detail',
    admin: 'Upload & Kualitas Data',
  };

  function setRoute(route, skipHash = false) {
    if (!TITLES[route]) route = 'overview';
    state.route = route;
    if (!skipHash && window.location.hash !== '#' + route) {
      history.replaceState(null, '', '#' + route);
    }
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.route === route));
    document.getElementById('pageTitle').textContent = TITLES[route] || 'Dashboard';
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.remove('open');
    render();
    document.getElementById('main-content').scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function render() {
    const main = document.getElementById('main-content');
    const pill = document.getElementById('snapshotPill');
    const ds = getDataset();
    if (pill) {
      const semLabel = state.semester === 'ALL' ? 'ALL SMT' : `Semester ${state.semester}`;
      pill.textContent = `${semLabel} | Snapshot 19 Des 2026 | Update 16.19 WIB`;
    }

    switch (state.route) {
      case 'overview': renderOverview(main, ds); break;
      case 'hierarchy': renderHierarchy(main, ds); break;
      case 'target': renderTarget(main); break;
      case 'daily': renderDaily(main); break;
      case 'forecast': renderForecast(main); break;
      case 'finance': renderFinance(main); break;
      case 'cohort': renderCohort(main); break;
      case 'schools': renderSchools(main); break;
      case 'brosur': renderBrosur(main); break;
      case 'students': renderStudents(main); break;
      case 'admin': renderAdmin(main); break;
      default: renderOverview(main, ds);
    }
  }

  // ==================== 1. RINGKASAN EKSEKUTIF ====================
  function renderOverview(main, ds) {
    const cur = getActiveSummary();
    const isAllWil = state.wilayahFilter === 'ALL';
    const pctTargetCalc = cur.target ? (cur.ta2627 / cur.target) * 100 : null;
    const yoyClass = cur.selisihYoY >= 0 ? 'badge-success' : 'badge-danger';
    const akhirLabel = state.semester === 'ALL' ? 'Akhir TA 25/26' : 'Akhir SMT 1 TA 25/26';

    // Alerts: selisihHari >= 7 OR pctJT >= 40
    const focus = getFocusInfo();
    const alertSource = isAllWil ? ds.wilayah : (state.wilayahFilter === focus.code && state.semester === 'ALL' ? DATA.allSmt.cendanaLocations : [cur]);
    const alerts = [];
    alertSource.forEach(item => {
      if (item.selisihHari !== null && item.selisihHari >= 7) {
        alerts.push({
          type: 'danger',
          title: item.nama,
          desc: `Tidak ada pendaftar baru sejak ${item.tglAkhirRaw || '-'} (${item.selisihHari} hari).`,
          badge: `${item.selisihHari} hari`,
          kode: item.kode,
          level: item.level,
        });
      }
      if (item.pctJT !== null && item.pctJT >= 40 && item.angs > 0) {
        alerts.push({
          type: 'warning',
          title: item.nama,
          desc: `${fmtInt(item.jTempo)} dari ${fmtInt(item.angs)} siswa angsuran telah jatuh tempo.`,
          badge: `JT ${fmtPct(item.pctJT, 1)}`,
          kode: item.kode,
          level: item.level,
        });
      }
    });
    alerts.sort((a, b) => (a.type === 'danger' ? -1 : 1) - (b.type === 'danger' ? -1 : 1));

    const rankingLabel = isAllWil
      ? 'Peringkat 15 Wilayah (% Pencapaian Target)'
      : `Perbandingan Area/Lokasi di ${cur.nama}`;

    main.innerHTML = `
      <div class="kpi-strip cols-6">
        <div class="kpi-cell interactive" data-kpi-go="hierarchy" title="Buka rincian Wilayah & Lokasi">
          <span class="kpi-label">DASIS TA 26/27 (LN+AG)</span>
          <span class="kpi-value">${fmtInt(cur.ta2627)}</span>
          <span class="kpi-meta">${cur.jmlLok ? `${fmtInt(cur.jmlLok)} lokasi, rataan ${fmtDec(cur.rataan)}` : `Form saja: ${fmtInt(cur.formSaja)}`}</span>
        </div>
        <div class="kpi-cell interactive" data-kpi-go="daily" title="Buka Tren Harian">
          <span class="kpi-label">Pertumbuhan YoY</span>
          <span class="kpi-value">${signedInt(cur.selisihYoY)}</span>
          <span class="kpi-meta"><span class="badge ${yoyClass}">${fmtPct(cur.pctYoY, 1)}</span> vs ${fmtInt(cur.ta2526)}</span>
        </div>
        <div class="kpi-cell interactive" data-kpi-go="forecast" title="Buka Proyeksi Target">
          <span class="kpi-label">vs ${akhirLabel}</span>
          <span class="kpi-value">${signedInt(cur.selisihAkhir)}</span>
          <span class="kpi-meta">${fmtPct(cur.pctAkhir, 1)} dari ${fmtInt(cur.akhirTaLalu)}</span>
        </div>
        <div class="kpi-cell interactive" data-kpi-go="target" title="Buka Capaian Target Organik">
          <span class="kpi-label">Pencapaian Target</span>
          <span class="kpi-value">${pctTargetCalc !== null ? fmtPct(pctTargetCalc, 1) : 'N/A'}</span>
          <span class="kpi-meta">Target ${fmtInt(cur.target)} (sisa ${fmtInt(cur.selisihTarget)})</span>
        </div>
        <div class="kpi-cell interactive" data-kpi-go="finance" title="Buka Keuangan & Piutang">
          <span class="kpi-label">Lunas vs Angsuran</span>
          <span class="kpi-value">${fmtPct(cur.pctLunas, 1)}</span>
          <span class="kpi-meta">${fmtInt(cur.lunas)} lunas | ${fmtInt(cur.angs)} angsuran</span>
        </div>
        <div class="kpi-cell interactive" data-kpi-go="students-batal" title="Lihat daftar siswa batal">
          <span class="kpi-label">Siswa Batal</span>
          <span class="kpi-value">${fmtInt(cur.batal)}</span>
          <span class="kpi-meta"><span class="badge ${cur.pctBatal >= 3 ? 'badge-warning' : 'badge-neutral'}">${fmtPct(cur.pctBatal, 1)}</span> Form saja: ${fmtInt(cur.formSaja)}</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Komposisi Status Pembayaran</h2>
            <p class="panel-subtitle">Total LN + AG + FORM: <strong class="tabular">${fmtInt(cur.lnAgForm)}</strong> siswa (${esc(cur.nama)})</p>
          </div>
          <span class="badge badge-neutral">Update: ${esc(cur.tglAkhirRaw || '-')}</span>
        </div>
        <div class="panel-body" id="ovComposition"></div>
      </div>

      <div class="grid-asymmetric">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">${esc(rankingLabel)}</h2>
              <p class="panel-subtitle">Garis putus-putus menandai acuan 85%. Klik baris untuk memfokuskan wilayah.</p>
            </div>
            ${!isAllWil ? `<button type="button" class="btn btn-sm" id="ovResetWil">Lihat Semua Wilayah</button>` : ''}
          </div>
          <div class="panel-body chart-box" id="ovRanking"></div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Perlu Perhatian</h2>
              <p class="panel-subtitle">Lokasi stagnan (>= 7 hari) atau jatuh tempo angsuran >= 40%</p>
            </div>
            <span class="badge ${alerts.length ? 'badge-danger' : 'badge-success'}">${alerts.length} item</span>
          </div>
          <div class="alert-list" id="ovAlerts">
            ${alerts.length === 0
              ? `<div class="empty-state"><p>Tidak ada peringatan aktif pada filter saat ini.</p></div>`
              : alerts.slice(0, 8).map(a => `
                <div class="alert-row clickable" data-alert-kode="${esc(a.kode || '')}" data-alert-level="${esc(a.level || '')}" data-alert-name="${esc(a.title)}">
                  <div>
                    <div class="alert-title">${esc(a.title)}</div>
                    <div class="alert-desc">${esc(a.desc)}</div>
                  </div>
                  <span class="badge ${a.type === 'danger' ? 'badge-danger' : 'badge-warning'}">${esc(a.badge)}</span>
                </div>
              `).join('')}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Distribusi per Kode Kategori Siswa (V sampai Q)</h2>
            <p class="panel-subtitle">Arti resmi huruf kode belum tersedia. Label dapat diisi di menu Upload & Kualitas Data.</p>
          </div>
          <label class="check-label">
            <input type="checkbox" id="toggleEmptyCodes" ${state.hideEmptyCodes ? 'checked' : ''}>
            <span>Sembunyikan kode kosong (0)</span>
          </label>
        </div>
        <div class="panel-body">
          <div class="chart-box" id="ovCodesChart"></div>
          <div class="chart-legend">
            <div class="legend-item"><span class="legend-swatch" style="background:#0E6B5E"></span><span>TA 26/27</span></div>
            <div class="legend-item"><span class="legend-swatch" style="background:#9FB0BE"></span><span>TA 25/26</span></div>
          </div>
        </div>
      </div>
    `;

    // Stacked composition bar
    CHARTS.renderStackedBar(document.getElementById('ovComposition'), [
      { label: 'Lunas (>=100%)', value: cur.lunas, color: '#0E6B5E' },
      { label: 'Angsuran Belum JT', value: cur.blmJT, color: '#2E6F9E' },
      { label: 'Angsuran Jatuh Tempo', value: cur.jTempo, color: '#B42318' },
      { label: 'Form Saja', value: cur.formSaja, color: '#B86B11' },
    ]);

    // Ranked bars
    let rankRows = isAllWil
      ? [...ds.wilayah].sort((a, b) => (b.pctTarget || 0) - (a.pctTarget || 0))
      : (state.wilayahFilter === focus.code && state.semester === 'ALL'
        ? [...DATA.allSmt.cendanaAreas].sort((a, b) => (b.pctTarget || 0) - (a.pctTarget || 0))
        : [cur]);

    CHARTS.renderRankedBars(
      document.getElementById('ovRanking'),
      rankRows.map(w => ({
        kode: w.kode,
        level: w.level,
        label: w.nama,
        value: w.target ? (w.ta2627 / w.target) * 100 : 0,
        highlight: w.kode === focus.code,
        tooltip: `${fmtInt(w.ta2627)} / ${fmtInt(w.target)} siswa (YoY: ${fmtPct(w.pctYoY, 1)})`,
      })),
      {
        onClick: (it) => {
          if (it.level === 'WILAYAH') {
            state.wilayahFilter = it.kode;
            document.getElementById('globalWilayahFilter').value = it.kode;
            render();
          } else if (it.level === 'AREA') {
            setRoute('hierarchy');
          }
        },
      }
    );

    const resetBtn = document.getElementById('ovResetWil');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      state.wilayahFilter = 'ALL';
      document.getElementById('globalWilayahFilter').value = 'ALL';
      render();
    });

    // Grouped bars V-Q
    const groups = DATA.codes
      .map(c => ({
        label: c,
        title: kodeLabel(c),
        subLabel: state.kodeLabels[c] ? state.kodeLabels[c].slice(0, 8) : '',
        a: cur.b26[c] || 0,
        b: cur.b25[c] || 0,
      }))
      .filter(g => !state.hideEmptyCodes || g.a > 0 || g.b > 0);
    CHARTS.renderGroupedBars(document.getElementById('ovCodesChart'), groups);

    document.getElementById('toggleEmptyCodes').addEventListener('change', (e) => {
      state.hideEmptyCodes = e.target.checked;
      renderOverview(main, ds);
    });

    main.querySelectorAll('[data-kpi-go]').forEach(el => {
      el.addEventListener('click', () => {
        const dest = el.dataset.kpiGo;
        if (dest === 'students-batal') {
          state.stuBatal = 'BATAL';
          state.stuPage = 1;
          setRoute('students');
        } else {
          setRoute(dest);
        }
      });
    });

    main.querySelectorAll('[data-alert-kode]').forEach(el => {
      el.addEventListener('click', () => {
        const lvl = el.dataset.alertLevel;
        const kode = el.dataset.alertKode;
        const nama = el.dataset.alertName;
        if (lvl === 'WILAYAH' && kode) {
          state.wilayahFilter = kode;
          document.getElementById('globalWilayahFilter').value = kode;
          setRoute('hierarchy');
        } else if (nama) {
          state.stuLok = nama.toUpperCase();
          state.stuPage = 1;
          setRoute('students');
        }
      });
    });
  }

  // ==================== 2. HIERARKI WILAYAH / AREA / LOKASI ====================
  function renderHierarchy(main, ds) {
    const q = state.hierSearch.trim().toLowerCase();
    const list = ds.wilayah.filter(w => {
      if (state.wilayahFilter !== 'ALL' && w.kode !== state.wilayahFilter) return false;
      if (!q) return true;
      return w.nama.toLowerCase().includes(q) || w.kode.toLowerCase().includes(q);
    });

    const { key, dir } = state.hierSort;
    list.sort((a, b) => {
      const av = a[key] ?? -Infinity;
      const bv = b[key] ?? -Infinity;
      if (typeof av === 'string') return dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return dir === 'asc' ? av - bv : bv - av;
    });

    const focus = getFocusInfo();
    const sortArrow = (k) => key === k ? (dir === 'asc' ? ' ▲' : ' ▼') : '';
    const hasChild = (w) => state.semester === 'ALL' && w.kode === focus.code;

    const rowHTML = (r, rowClass = '', opts = {}) => {
      const pctT = r.target ? (r.ta2627 / r.target) * 100 : null;
      const expandControl = opts.expandable
        ? `<button type="button" class="expand-btn" data-expand="${esc(r.kode)}" aria-label="Buka rincian ${esc(r.nama)}">${state.hierExpanded[r.kode] ? '-' : '+'}</button>`
        : '';
      const drillBtn = opts.canDrillStudent
        ? ` <button type="button" class="btn btn-sm" data-drill-lok="${esc(r.nama)}" style="margin-left:6px;height:24px;padding:0 7px;font-size:11px;">Siswa</button>`
        : '';
      return `
        <tr class="${rowClass}">
          <td class="mono-id">${esc(r.kode || '-')}</td>
          <td>${expandControl}${esc(r.nama)}${opts.tag ? ` <span class="badge badge-neutral" style="margin-left:4px">${esc(opts.tag)}</span>` : ''}${drillBtn}</td>
          <td class="num">${r.jmlLok !== null && r.jmlLok !== undefined ? fmtInt(r.jmlLok) : '-'}</td>
          <td class="num">${r.rataan !== null && r.rataan !== undefined ? fmtDec(r.rataan, 1) : 'N/A'}</td>
          <td class="num"><strong>${fmtInt(r.ta2627)}</strong></td>
          <td class="num">${fmtInt(r.ta2526)}</td>
          <td class="num"><span class="badge ${r.selisihYoY >= 0 ? 'badge-success' : 'badge-danger'}">${fmtPct(r.pctYoY, 1)}</span></td>
          <td class="num">${r.target ? fmtInt(r.target) : '-'}</td>
          <td class="num"><span class="badge ${targetBadgeClass(pctT)}">${pctT !== null ? fmtPct(pctT, 1) : 'N/A'}</span></td>
          <td class="num">${r.selisihHari !== null ? `${r.selisihHari} hr` : '-'}</td>
          <td class="num">${fmtInt(r.batal)} (${fmtPct(r.pctBatal, 1)})</td>
          <td class="num">${fmtInt(r.formSaja)}</td>
          <td class="num">${fmtInt(r.angs)} (${fmtPct(r.pctAngs, 1)})</td>
          <td class="num">${fmtInt(r.jTempo)}</td>
          <td class="num">${fmtInt(r.lunas)}</td>
        </tr>
      `;
    };

    let tbody = '';
    list.forEach(w => {
      const canExp = hasChild(w);
      tbody += rowHTML(w, '', { expandable: canExp });
      if (canExp && state.hierExpanded[w.kode]) {
        DATA.allSmt.cendanaAreas.forEach(area => {
          tbody += rowHTML(area, 'row-area row-child', { expandable: true });
          if (state.hierExpanded[area.kode]) {
            DATA.allSmt.cendanaLocations.filter(l => l.parentCode === area.kode).forEach(lok => {
              tbody += rowHTML(lok, 'row-grandchild', { canDrillStudent: true });
            });
          }
        });
        // Unit mitra SMAIT HARAPAN CENDANA (in total)
        DATA.allSmt.cendanaLocations.filter(l => l.level === 'UNIT_MITRA').forEach(u => {
          tbody += rowHTML(u, 'row-child', { tag: 'Unit Mitra', canDrillStudent: true });
        });
      }
    });
    if (state.wilayahFilter === 'ALL' && !q) {
      tbody += rowHTML(ds.total, 'row-total');
    }

    main.innerHTML = `
      <div class="toolbar-row">
        <div class="filter-group">
          <div class="search-wrap">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" class="input" id="hierSearchInput" placeholder="Cari wilayah atau kode..." value="${esc(state.hierSearch)}">
          </div>
        </div>
        <div class="filter-group">
          <button type="button" class="btn" id="hierExportBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
            <span>Ekspor CSV</span>
          </button>
        </div>
      </div>

      ${state.semester === 'ALL' && (state.wilayahFilter === 'ALL' || state.wilayahFilter === focus.code) ? `
        <div class="notice notice-info">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
          <div>Baris <strong>${esc(focus.name)} (${esc(focus.code)})</strong> dapat di-expand hingga level Area dan Lokasi.${DATA.allSmt.smaitOutsideTotal ? ` Unit terpisah <strong>${esc(DATA.allSmt.smaitOutsideTotal.nama)} (${esc(DATA.allSmt.smaitOutsideTotal.kode)})</strong> mencatat ${fmtInt(DATA.allSmt.smaitOutsideTotal.ta2627)} siswa di luar baris total wilayah.` : ''}</div>
        </div>
      ` : ''}

      <div class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-sort="kode">Kode${sortArrow('kode')}</th>
                <th class="sortable" data-sort="nama">Wilayah / Area / Lokasi${sortArrow('nama')}</th>
                <th class="num sortable" data-sort="jmlLok">Lok${sortArrow('jmlLok')}</th>
                <th class="num sortable" data-sort="rataan">Rataan${sortArrow('rataan')}</th>
                <th class="num sortable" data-sort="ta2627">TA 26/27${sortArrow('ta2627')}</th>
                <th class="num sortable" data-sort="ta2526">TA 25/26${sortArrow('ta2526')}</th>
                <th class="num sortable" data-sort="pctYoY">YoY${sortArrow('pctYoY')}</th>
                <th class="num sortable" data-sort="target">Target${sortArrow('target')}</th>
                <th class="num sortable" data-sort="pctTarget">Capaian${sortArrow('pctTarget')}</th>
                <th class="num sortable" data-sort="selisihHari">Selisih Hr${sortArrow('selisihHari')}</th>
                <th class="num sortable" data-sort="batal">Batal${sortArrow('batal')}</th>
                <th class="num">Form</th>
                <th class="num sortable" data-sort="angs">Angsuran${sortArrow('angs')}</th>
                <th class="num sortable" data-sort="jTempo">J Tempo${sortArrow('jTempo')}</th>
                <th class="num sortable" data-sort="lunas">Lunas${sortArrow('lunas')}</th>
              </tr>
            </thead>
            <tbody id="hierTbody">${tbody || '<tr><td colspan="15"><div class="empty-state"><p>Tidak ada wilayah yang cocok dengan pencarian.</p></div></td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    let hierTimer;
    document.getElementById('hierSearchInput').addEventListener('input', (e) => {
      state.hierSearch = e.target.value;
      clearTimeout(hierTimer);
      hierTimer = setTimeout(() => {
        const curQ = state.hierSearch.trim().toLowerCase();
        const filtered = ds.wilayah.filter(w => {
          if (state.wilayahFilter !== 'ALL' && w.kode !== state.wilayahFilter) return false;
          if (!curQ) return true;
          return w.nama.toLowerCase().includes(curQ) || w.kode.toLowerCase().includes(curQ);
        });
        let html = '';
        filtered.forEach(w => {
          const canExp = hasChild(w);
          html += rowHTML(w, '', { expandable: canExp });
          if (canExp && state.hierExpanded[w.kode]) {
            DATA.allSmt.cendanaAreas.forEach(area => {
              html += rowHTML(area, 'row-area row-child', { expandable: true });
              if (state.hierExpanded[area.kode]) {
                DATA.allSmt.cendanaLocations.filter(l => l.parentCode === area.kode).forEach(lok => {
                  html += rowHTML(lok, 'row-grandchild', { canDrillStudent: true });
                });
              }
            });
            DATA.allSmt.cendanaLocations.filter(l => l.level === 'UNIT_MITRA').forEach(u => {
              html += rowHTML(u, 'row-child', { tag: 'Unit Mitra', canDrillStudent: true });
            });
          }
        });
        if (state.wilayahFilter === 'ALL' && !curQ) html += rowHTML(ds.total, 'row-total');
        const tb = document.getElementById('hierTbody');
        if (tb) {
          tb.innerHTML = html || '<tr><td colspan="15"><div class="empty-state"><p>Tidak ada wilayah yang cocok dengan pencarian.</p></div></td></tr>';
          tb.querySelectorAll('.expand-btn').forEach(btn => {
            btn.addEventListener('click', () => { state.hierExpanded[btn.dataset.expand] = !state.hierExpanded[btn.dataset.expand]; renderHierarchy(main, ds); });
          });
          tb.querySelectorAll('[data-drill-lok]').forEach(btn => {
            btn.addEventListener('click', () => { state.stuLok = btn.dataset.drillLok.toUpperCase(); state.stuPage = 1; setRoute('students'); });
          });
        }
      }, 120);
    });

    main.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.hierSort.key === k) state.hierSort.dir = state.hierSort.dir === 'asc' ? 'desc' : 'asc';
        else state.hierSort = { key: k, dir: k === 'nama' || k === 'kode' ? 'asc' : 'desc' };
        renderHierarchy(main, ds);
      });
    });

    main.querySelectorAll('.expand-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.expand;
        state.hierExpanded[k] = !state.hierExpanded[k];
        renderHierarchy(main, ds);
      });
    });

    main.querySelectorAll('[data-drill-lok]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.stuLok = btn.dataset.drillLok.toUpperCase();
        state.stuPage = 1;
        setRoute('students');
      });
    });

    document.getElementById('hierExportBtn').addEventListener('click', () => {
      const headers = ['Kode', 'Nama', 'Jml_Lok', 'Rataan', 'TA_2627', 'TA_2526', 'Selisih_YoY', 'Pct_YoY', 'Target', 'Pct_Target', 'Selisih_Hari', 'Batal', 'Form_Saja', 'Angsuran', 'J_Tempo', 'Lunas'];
      const rows = list.map(w => [w.kode, w.nama, w.jmlLok ?? '', w.rataan ?? '', w.ta2627, w.ta2526, w.selisihYoY, w.pctYoY ?? '', w.target ?? '', w.pctTarget ?? '', w.selisihHari ?? '', w.batal, w.formSaja, w.angs, w.jTempo, w.lunas]);
      downloadCSV(`DASIS_Wilayah_${state.semester}.csv`, headers, rows);
    });
  }

  // ==================== 3. CAPAIAN TARGET ORGANIK & 12/PPLS ====================
  function renderTarget(main) {
    const ct = DATA.capaianTarget;
    const isNas = state.targetScope === 'NASIONAL';
    const rows = isNas
      ? (state.wilayahFilter === 'ALL' ? ct.wilayah : ct.wilayah.filter(w => w.kode === state.wilayahFilter))
      : ct.cendanaAreas;
    const tot = ct.total;
    const pct12Valid = tot.target12ValidSum > 0 ? (tot.realisasi12ValidSum / tot.target12ValidSum) * 100 : null;

    main.innerHTML = `
      <div class="notice notice-warning">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>
        <div><strong>Khusus Lokasi Organik (tanpa kerjasama/mitra).</strong> Total realisasi (${fmtInt(tot.realisasiAll)}) wajar berbeda dari ALL SMT (${fmtInt(DATA.allSmt.total.ta2627)}). Ditemukan <strong>${ct.meta.errorNACount}</strong> nilai target <code>#N/A</code> pada segmen 12/PPLS yang dikecualikan dari kalkulasi total bersih.</div>
      </div>

      <div class="toolbar-row">
        <div class="segmented" role="group" aria-label="Cakupan capaian target">
          <button type="button" data-tscope="NASIONAL" class="${isNas ? 'active' : ''}">Nasional (15 Wilayah)</button>
          <button type="button" data-tscope="CENDANA" class="${!isNas ? 'active' : ''}">Area ${esc(getFocusInfo().name)}</button>
        </div>
        <button type="button" class="btn" id="targetExportBtn">Ekspor CSV</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Target All TA 26/27</span>
          <span class="kpi-value">${fmtInt(tot.targetAll)}</span>
          <span class="kpi-meta">Seluruh lokasi organik</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Realisasi All TA 26/27</span>
          <span class="kpi-value">${fmtInt(tot.realisasiAll)}</span>
          <span class="kpi-meta"><span class="badge ${targetBadgeClass(tot.pctAll)}">${fmtPct(tot.pctAll, 2)}</span> tercapai</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Realisasi 12/PPLS TA 25/26</span>
          <span class="kpi-value">${fmtInt(tot.realisasi12Lalu)}</span>
          <span class="kpi-meta">Tahun lalu (baseline)</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Realisasi 12/PPLS TA 26/27</span>
          <span class="kpi-value">${fmtInt(tot.realisasi12)}</span>
          <span class="kpi-meta">Valid bersih: ${pct12Valid !== null ? fmtPct(pct12Valid, 2) : 'N/A'} (${tot.excluded12Count} wil. N/A)</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Tabel Target All & Segmen 12/PPLS</h2>
            <p class="panel-subtitle">Istilah resmi 12/PPLS menunggu konfirmasi pemilik data (PRD Bagian 12).</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Kode</th>
                <th>Nama</th>
                <th class="num">Target All</th>
                <th class="num">Realisasi All</th>
                <th class="num">% Capaian All</th>
                <th class="num">12/PPLS TA 25/26</th>
                <th class="num">Target 12/PPLS</th>
                <th class="num">Realisasi 12/PPLS</th>
                <th class="num">% 12/PPLS</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td class="mono-id">${esc(r.kode || '-')}</td>
                  <td>${esc(r.nama)}</td>
                  <td class="num">${fmtInt(r.targetAll)}</td>
                  <td class="num"><strong>${fmtInt(r.realisasiAll)}</strong></td>
                  <td class="num"><span class="badge ${targetBadgeClass(r.pctAll)}">${fmtPct(r.pctAll, 2)}</span></td>
                  <td class="num">${fmtInt(r.realisasi12Lalu)}</td>
                  <td class="num">${r.target12 !== null ? fmtInt(r.target12) : '<span class="badge badge-neutral">N/A</span>'}</td>
                  <td class="num">${fmtInt(r.realisasi12)}</td>
                  <td class="num">${r.target12 !== null ? `<span class="badge ${targetBadgeClass(r.pct12)}">${fmtPct(r.pct12, 2)}</span>` : '<span class="badge badge-neutral">N/A</span>'}</td>
                </tr>
              `).join('')}
              ${isNas && state.wilayahFilter === 'ALL' ? `
                <tr class="row-total">
                  <td>-</td>
                  <td>JUMLAH (Bersih tanpa #N/A)</td>
                  <td class="num">${fmtInt(tot.targetAll)}</td>
                  <td class="num">${fmtInt(tot.realisasiAll)}</td>
                  <td class="num"><span class="badge ${targetBadgeClass(tot.pctAll)}">${fmtPct(tot.pctAll, 2)}</span></td>
                  <td class="num">${fmtInt(tot.realisasi12Lalu)}</td>
                  <td class="num">${fmtInt(tot.target12ValidSum)}*</td>
                  <td class="num">${fmtInt(tot.realisasi12ValidSum)}*</td>
                  <td class="num"><span class="badge ${targetBadgeClass(pct12Valid)}">${fmtPct(pct12Valid, 2)}</span></td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </div>
    `;

    main.querySelectorAll('[data-tscope]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.targetScope = btn.dataset.tscope;
        renderTarget(main);
      });
    });

    document.getElementById('targetExportBtn').addEventListener('click', () => {
      const headers = ['Kode', 'Nama', 'Target_All', 'Realisasi_All', 'Pct_All', 'Real_12PPLS_2526', 'Target_12PPLS', 'Real_12PPLS_2627', 'Pct_12PPLS'];
      const out = rows.map(r => [r.kode, r.nama, r.targetAll ?? '', r.realisasiAll ?? '', r.pctAll ?? '', r.realisasi12Lalu ?? '', r.target12 ?? 'N/A', r.realisasi12 ?? '', r.pct12 ?? 'N/A']);
      downloadCSV(`DASIS_Capaian_Target_${state.targetScope}.csv`, headers, out);
    });
  }

  // ==================== 4. TREN PENDAFTARAN HARIAN ====================
  function renderDaily(main) {
    const ph = DATA.perhari;
    let pool = [];
    if (state.dailyGroup === 'WILAYAH') pool = [ph.total, ...ph.wilayah];
    else if (state.dailyGroup === 'CENDANA_AREA') pool = ph.cendanaAreas;
    else pool = ph.cendanaLokasi;

    const getKey = (s) => s.level === 'TOTAL' ? 'TOTAL' : (s.kode || s.nama);
    let selectedKeys = state.dailySelected.filter(k => pool.some(p => getKey(p) === k));
    if (!selectedKeys.length && pool.length) selectedKeys = [getKey(pool[0])];
    state.dailySelected = selectedKeys;

    const totalLen = ph.dates.length;
    const sliceStart = state.dailyRange === 'ALL' ? 0 : Math.max(0, totalLen - parseInt(state.dailyRange, 10));
    const dates = ph.dates.slice(sliceStart);

    const series = selectedKeys.map((k, idx) => {
      const s = pool.find(p => getKey(p) === k);
      return { key: k, label: s.nama, color: SERIES_COLORS[idx % SERIES_COLORS.length], values: s.daily.slice(sliceStart) };
    });

    const periodSum = series[0] ? series[0].values.reduce((a, b) => a + b, 0) : 0;
    const periodAvg = dates.length ? periodSum / dates.length : 0;
    let periodPeak = 0, periodPeakDate = '';
    if (series[0]) {
      series[0].values.forEach((v, i) => { if (v > periodPeak) { periodPeak = v; periodPeakDate = dates[i]; } });
    }

    main.innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Rentang Aktif</span>
          <span class="kpi-value">${dates.length} hari</span>
          <span class="kpi-meta">${fmtDateID(dates[0])} - ${fmtDateID(dates[dates.length - 1])}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Total (${esc(series[0]?.label || '-')})</span>
          <span class="kpi-value">${fmtInt(periodSum)}</span>
          <span class="kpi-meta">Dari rentang tanggal terpilih</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Rata-rata per Hari</span>
          <span class="kpi-value">${fmtDec(periodAvg, 1)}</span>
          <span class="kpi-meta">Pendaftar / hari kalender</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Puncak Harian</span>
          <span class="kpi-value">${fmtInt(periodPeak)}</span>
          <span class="kpi-meta">${fmtDateID(periodPeakDate)}</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="filter-group">
            <div class="segmented" role="group" aria-label="Mode grafik">
              <button type="button" data-dmode="cumulative" class="${state.dailyMode === 'cumulative' ? 'active' : ''}">Kumulatif</button>
              <button type="button" data-dmode="daily" class="${state.dailyMode === 'daily' ? 'active' : ''}">Harian</button>
            </div>
            <div class="segmented" role="group" aria-label="Rentang tanggal">
              ${[['30', '30 Hari'], ['90', '90 Hari'], ['180', '180 Hari'], ['ALL', 'Semua']].map(([v, l]) =>
                `<button type="button" data-drange="${v}" class="${state.dailyRange === v ? 'active' : ''}">${l}</button>`
              ).join('')}
            </div>
          </div>
          <select class="select" id="dailyGroupSel" aria-label="Kelompok entitas">
            <option value="WILAYAH" ${state.dailyGroup === 'WILAYAH' ? 'selected' : ''}>Nasional & 15 Wilayah</option>
            <option value="CENDANA_AREA" ${state.dailyGroup === 'CENDANA_AREA' ? 'selected' : ''}>Area ${esc(getFocusInfo().name)}</option>
            <option value="CENDANA_LOK" ${state.dailyGroup === 'CENDANA_LOK' ? 'selected' : ''}>Lokasi ${esc(getFocusInfo().name)}</option>
          </select>
        </div>
        <div class="panel-body">
          <div class="chart-box" id="dailyChartBox"></div>
          <div class="chart-legend" style="margin-top:14px">
            <span style="font-weight:600;color:#141B1F;">Bandingkan (maks. 5):</span>
            ${pool.map(p => {
              const k = getKey(p);
              const sIdx = selectedKeys.indexOf(k);
              const active = sIdx >= 0;
              return `<button type="button" class="series-chip ${active ? 'selected' : ''}" data-skey="${esc(k)}">
                ${active ? `<span class="legend-swatch" style="background:${SERIES_COLORS[sIdx % SERIES_COLORS.length]}"></span>` : ''}
                <span>${esc(p.nama)}</span>
              </button>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    CHARTS.renderTimeSeries(document.getElementById('dailyChartBox'), dates, series, { mode: state.dailyMode });

    main.querySelectorAll('[data-dmode]').forEach(b => b.addEventListener('click', () => { state.dailyMode = b.dataset.dmode; renderDaily(main); }));
    main.querySelectorAll('[data-drange]').forEach(b => b.addEventListener('click', () => { state.dailyRange = b.dataset.drange; renderDaily(main); }));
    document.getElementById('dailyGroupSel').addEventListener('change', (e) => {
      state.dailyGroup = e.target.value;
      state.dailySelected = [];
      renderDaily(main);
    });
    main.querySelectorAll('[data-skey]').forEach(chip => {
      chip.addEventListener('click', () => {
        const k = chip.dataset.skey;
        const idx = state.dailySelected.indexOf(k);
        if (idx >= 0) {
          if (state.dailySelected.length > 1) state.dailySelected.splice(idx, 1);
          else showToast('Minimal 1 seri harus tetap dipilih.');
        } else {
          if (state.dailySelected.length >= 5) { showToast('Maksimal 5 seri perbandingan sekaligus.'); return; }
          state.dailySelected.push(k);
        }
        renderDaily(main);
      });
    });
  }

  // ==================== 5. KEUANGAN & PIUTANG ====================
  function renderFinance(main) {
    const all = getStudentObjects();
    const lokSet = [...new Set(all.map(s => s.lok))].sort();
    const rows = all.filter(s => {
      if (!state.financeIncludeBatal && s.isBatal) return false;
      if (state.financeLok !== 'ALL' && s.lok !== state.financeLok) return false;
      return true;
    });

    const sum = (fn) => rows.reduce((a, s) => a + fn(s), 0);
    const totalBiaya = sum(s => s.jmlBiaya);
    const totalDiskon = sum(s => s.biayaDiskon);
    const totalBayar = sum(s => s.jmlBayar);
    const totalTagihan = sum(s => s.tagihan);
    const collection = totalBiaya > 0 ? (totalBayar / totalBiaya) * 100 : 0;

    const countByType = { LN: 0, AG: 0, FR: 0 };
    const aging = { overdue: 0, overdueRp: 0, soon: 0, soonRp: 0, later: 0, laterRp: 0, paid: 0 };
    rows.forEach(s => {
      countByType[s.typeBayar] = (countByType[s.typeBayar] || 0) + 1;
      if (s.selisihJT === null) aging.paid++;
      else if (s.selisihJT < 0) { aging.overdue++; aging.overdueRp += s.tagihan; }
      else if (s.selisihJT <= 30) { aging.soon++; aging.soonRp += s.tagihan; }
      else { aging.later++; aging.laterRp += s.tagihan; }
    });

    const topUnpaid = [...rows].filter(s => s.tagihan > 0).sort((a, b) => (a.selisihJT ?? 999) - (b.selisihJT ?? 999) || b.tagihan - a.tagihan).slice(0, 15);

    main.innerHTML = `
      <div class="notice notice-info">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
        <div>Data detail keuangan saat ini tersedia khusus untuk <strong>${esc(getFocusInfo().name)}</strong> (sumber: <code>CEK DASIS perLOK</code>, ${fmtInt(all.length)} baris).</div>
      </div>

      <div class="toolbar-row">
        <div class="filter-group">
          <select class="select" id="finLokSel" aria-label="Filter lokasi">
            <option value="ALL">Semua Lokasi (${lokSet.length})</option>
            ${lokSet.map(l => `<option value="${esc(l)}" ${state.financeLok === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <label class="check-label">
            <input type="checkbox" id="finBatalChk" ${state.financeIncludeBatal ? 'checked' : ''}>
            <span>Sertakan siswa batal</span>
          </label>
        </div>
        <button type="button" class="btn" id="finToStudentsBtn">Buka Data Siswa Detail</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Total Biaya (JML BIAYA)</span>
          <span class="kpi-value" style="font-size:19px">${fmtRp(totalBiaya)}</span>
          <span class="kpi-meta">${fmtInt(rows.length)} siswa | Diskon ${fmtRp(totalDiskon)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Total Terbayar</span>
          <span class="kpi-value" style="font-size:19px">${fmtRp(totalBayar)}</span>
          <span class="kpi-meta">Collection rate <strong class="badge badge-success">${fmtPct(collection, 1)}</strong></span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Sisa Tagihan</span>
          <span class="kpi-value" style="font-size:19px;color:var(--danger)">${fmtRp(totalTagihan)}</span>
          <span class="kpi-meta">${fmtInt(countByType.AG)} siswa angsuran (AG)</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Jatuh Tempo (&lt; 0 hari)</span>
          <span class="kpi-value" style="font-size:19px">${fmtInt(aging.overdue)} siswa</span>
          <span class="kpi-meta">${fmtRp(aging.overdueRp)}</span>
        </div>
      </div>

      <div class="grid-two">
        <div class="panel">
          <div class="panel-header"><h2 class="panel-title">Komposisi Tipe Bayar</h2></div>
          <div class="panel-body" id="finTypeChart"></div>
        </div>
        <div class="panel">
          <div class="panel-header"><h2 class="panel-title">Aging Status Jatuh Tempo</h2></div>
          <div class="panel-body" id="finAgingChart"></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Prioritas Tindak Lanjut Tagihan (15 Teratas)</h2>
            <p class="panel-subtitle">Diurutkan dari keterlambatan terlama lalu nominal sisa tagihan terbesar. Klik baris untuk rincian.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>NOMOR NF</th>
                <th>Nama Siswa</th>
                <th>Lokasi</th>
                <th>Status</th>
                <th class="num">JML Biaya</th>
                <th class="num">JML Bayar</th>
                <th class="num">Tagihan</th>
                <th class="num">Selisih JT</th>
              </tr>
            </thead>
            <tbody>
              ${topUnpaid.length ? topUnpaid.map(s => `
                <tr class="clickable" data-open-stu="${s.idx}">
                  <td class="mono-id">${esc(s.nomorNF)}</td>
                  <td>${esc(maskName(s.namaSiswa))}${s.isBatal ? ' <span class="badge badge-danger">Batal</span>' : ''}</td>
                  <td>${esc(s.lok)}</td>
                  <td><span class="badge ${s.typeBayar === 'LN' ? 'badge-success' : 'badge-warning'}">${esc(s.typeBayar)}</span></td>
                  <td class="num">${fmtInt(s.jmlBiaya)}</td>
                  <td class="num">${fmtInt(s.jmlBayar)}</td>
                  <td class="num"><strong>${fmtInt(s.tagihan)}</strong></td>
                  <td class="num">${s.selisihJT !== null ? `<span class="badge ${s.selisihJT < 0 ? 'badge-danger' : 'badge-neutral'}">${fmtInt(s.selisihJT)} hr</span>` : '-'}</td>
                </tr>
              `).join('') : '<tr><td colspan="8"><div class="empty-state"><p>Tidak ada tagihan tersisa pada filter ini.</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    CHARTS.renderStackedBar(document.getElementById('finTypeChart'), [
      { label: 'LN (Lunas)', value: countByType.LN || 0, color: '#0E6B5E' },
      { label: 'AG (Angsuran)', value: countByType.AG || 0, color: '#B86B11' },
      { label: 'FR (Formulir)', value: countByType.FR || 0, color: '#7E8E9C' },
    ]);

    CHARTS.renderStackedBar(document.getElementById('finAgingChart'), [
      { label: 'Jatuh Tempo (< 0)', value: aging.overdue, color: '#B42318' },
      { label: '0-30 hari', value: aging.soon, color: '#B86B11' },
      { label: '> 30 hari', value: aging.later, color: '#2E6F9E' },
      { label: 'Lunas / Kosong', value: aging.paid, color: '#0E6B5E' },
    ]);

    document.getElementById('finLokSel').addEventListener('change', (e) => { state.financeLok = e.target.value; renderFinance(main); });
    document.getElementById('finBatalChk').addEventListener('change', (e) => { state.financeIncludeBatal = e.target.checked; renderFinance(main); });
    document.getElementById('finToStudentsBtn').addEventListener('click', () => {
      state.stuLok = state.financeLok;
      state.stuJT = 'OVERDUE';
      state.stuPage = 1;
      setRoute('students');
    });
    main.querySelectorAll('[data-open-stu]').forEach(tr => {
      tr.addEventListener('click', () => openStudentDrawer(all[parseInt(tr.dataset.openStu, 10)]));
    });
  }

  // ==================== 5B. RETENSI & KOHORT SISWA ====================
  function renderCohort(main) {
    const all = getStudentObjects();
    const lokSet = [...new Set(all.map(s => s.lok))].sort();
    const rows = all.filter(s => {
      if (!state.cohortIncludeBatal && s.isBatal) return false;
      if (state.cohortLok !== 'ALL' && s.lok !== state.cohortLok) return false;
      if (state.cohortSmtr !== 'ALL' && s.smtr !== state.cohortSmtr) return false;
      return true;
    });

    const total = rows.length;
    const segs = { NEW: [], RETAINED: [], REACTIVATED: [] };
    const byYear = {};
    const byLok = {};

    rows.forEach(s => {
      segs[s.cohort].push(s);
      byYear[s.cohortYear] = (byYear[s.cohortYear] || 0) + 1;
      if (!byLok[s.lok]) byLok[s.lok] = { lok: s.lok, kl: s.kl, total: 0, NEW: 0, RETAINED: 0, REACTIVATED: 0, biaya: 0 };
      byLok[s.lok].total++;
      byLok[s.lok][s.cohort]++;
      byLok[s.lok].biaya += s.jmlBiaya;
    });

    const segSummary = (key, label) => {
      const list = segs[key];
      const n = list.length;
      const biaya = list.reduce((a, s) => a + s.jmlBiaya, 0);
      const bayar = list.reduce((a, s) => a + s.jmlBayar, 0);
      const lunas = list.filter(s => s.typeBayar === 'LN').length;
      const avgForm = n ? list.reduce((a, s) => a + s.biayaFormulir, 0) / n : 0;
      return {
        key, label, n,
        pct: total ? (n / total) * 100 : 0,
        biaya, bayar,
        collection: biaya ? (bayar / biaya) * 100 : 0,
        pctLunas: n ? (lunas / n) * 100 : 0,
        avgForm,
      };
    };

    const sNew = segSummary('NEW', 'Baru Daftar');
    const sRet = segSummary('RETAINED', 'Daftar Ulang (Retained)');
    const sRea = segSummary('REACTIVATED', 'Reactivated (Angkatan <= 24)');
    const segTable = [sNew, sRet, sRea];

    const lokRows = Object.values(byLok).map(l => ({
      ...l,
      pctNew: l.total ? (l.NEW / l.total) * 100 : 0,
      pctRet: l.total ? (l.RETAINED / l.total) * 100 : 0,
      pctRea: l.total ? (l.REACTIVATED / l.total) * 100 : 0,
    }));

    const { key: sk, dir: sd } = state.cohortSort;
    lokRows.sort((a, b) => {
      const av = a[sk] ?? 0;
      const bv = b[sk] ?? 0;
      if (typeof av === 'string') return sd === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return sd === 'asc' ? av - bv : bv - av;
    });
    const arrow = (k) => sk === k ? (sd === 'asc' ? ' ▲' : ' ▼') : '';

    const reactYears = Object.keys(byYear).map(Number).filter(y => y <= 2024).sort((a, b) => a - b);
    const reactRange = reactYears.length ? `${reactYears[0]}-${reactYears[reactYears.length - 1]}` : '-';

    main.innerHTML = `
      <div class="notice notice-info">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
        <div>Klasifikasi diturunkan dari kode tahun angkatan pada <code>NOMOR NF</code> (format <code>KL-YY-SEQ</code>) di dataset <strong>${esc(getFocusInfo().name)}</strong>: <strong>Baru</strong> (<code>YY = 26</code>), <strong>Daftar Ulang / Retained</strong> (<code>YY = 25</code>), dan <strong>Reactivated</strong> (<code>YY &lt;= 24</code>, angkatan 2+ tahun lalu). Akurasi jeda antar-semester penuh dapat ditingkatkan jika histori transaksi TA sebelumnya tersedia.</div>
      </div>

      <div class="toolbar-row">
        <div class="filter-group">
          <select class="select" id="cohLokSel" aria-label="Filter lokasi">
            <option value="ALL">Semua Lokasi (${lokSet.length})</option>
            ${lokSet.map(l => `<option value="${esc(l)}" ${state.cohortLok === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <select class="select" id="cohSmtrSel" aria-label="Filter semester">
            <option value="ALL" ${state.cohortSmtr === 'ALL' ? 'selected' : ''}>Semua Semester</option>
            <option value="1" ${state.cohortSmtr === '1' ? 'selected' : ''}>Semester 1</option>
            <option value="2" ${state.cohortSmtr === '2' ? 'selected' : ''}>Semester 2</option>
          </select>
          <label class="check-label">
            <input type="checkbox" id="cohBatalChk" ${state.cohortIncludeBatal ? 'checked' : ''}>
            <span>Sertakan siswa batal</span>
          </label>
        </div>
        <button type="button" class="btn" id="cohExportBtn">Ekspor CSV</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Total Siswa Dianalisis</span>
          <span class="kpi-value">${fmtInt(total)}</span>
          <span class="kpi-meta">${state.cohortIncludeBatal ? 'Aktif + Batal' : 'Siswa aktif saja'}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Baru Daftar (New, YY=26)</span>
          <span class="kpi-value">${fmtInt(sNew.n)}</span>
          <span class="kpi-meta"><span class="badge badge-accent">${fmtPct(sNew.pct, 1)}</span> ${fmtRp(sNew.biaya)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Daftar Ulang (Retained, YY=25)</span>
          <span class="kpi-value">${fmtInt(sRet.n)}</span>
          <span class="kpi-meta"><span class="badge badge-success">${fmtPct(sRet.pct, 1)}</span> ${fmtRp(sRet.biaya)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Reactivated (Angkatan &lt;= 24)</span>
          <span class="kpi-value">${fmtInt(sRea.n)}</span>
          <span class="kpi-meta"><span class="badge badge-warning">${fmtPct(sRea.pct, 1)}</span> Thn ${reactRange}</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Komposisi Kohort Pendaftaran</h2>
            <p class="panel-subtitle">Proporsi siswa baru, daftar ulang (retained), dan daftar kembali (reactivated).</p>
          </div>
        </div>
        <div class="panel-body" id="cohComposition"></div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Sebaran Tahun Angkatan Pertama (NOMOR NF)</h2>
            <p class="panel-subtitle">Jumlah siswa TA 26/27 berdasarkan tahun pertama kali terdaftar (2018 sampai 2026).</p>
          </div>
        </div>
        <div class="panel-body">
          <div class="chart-box" id="cohYearChart"></div>
          <div class="chart-legend">
            <div class="legend-item"><span class="legend-swatch" style="background:#0E6B5E"></span><span>Baru (2026)</span></div>
            <div class="legend-item"><span class="legend-swatch" style="background:#2E6F9E"></span><span>Retained (2025)</span></div>
            <div class="legend-item"><span class="legend-swatch" style="background:#B86B11"></span><span>Reactivated (&lt;=2024)</span></div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Ringkasan Nilai & Pembayaran per Segmen</h2>
            <p class="panel-subtitle">Klik tombol Siswa untuk melihat daftar nama tiap segmen.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Segmen</th>
                <th class="num">Siswa</th>
                <th class="num">Total Biaya</th>
                <th class="num">Collection Rate</th>
                <th class="num">Lunas</th>
                <th class="num">Rata2 Form</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${segTable.map(s => `
                <tr>
                  <td>${cohortBadgeHTML(s.key)}</td>
                  <td class="num"><strong>${fmtInt(s.n)}</strong> (${fmtPct(s.pct, 1)})</td>
                  <td class="num">${fmtRp(s.biaya)}</td>
                  <td class="num">${fmtPct(s.collection, 1)}</td>
                  <td class="num">${fmtPct(s.pctLunas, 1)}</td>
                  <td class="num">${fmtRp(s.avgForm)}</td>
                  <td><button type="button" class="btn btn-sm" data-drill-seg="${s.key}">Siswa</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Rincian Retensi & Kohort per Lokasi</h2>
            <p class="panel-subtitle">Klik judul kolom untuk mengurutkan. Klik tombol Siswa untuk membuka daftar terfilter.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>KL</th>
                <th class="sortable" data-sort="lok">Lokasi${arrow('lok')}</th>
                <th class="num sortable" data-sort="total">Total${arrow('total')}</th>
                <th class="num sortable" data-sort="NEW">Baru Daftar${arrow('NEW')}</th>
                <th class="num sortable" data-sort="pctNew">% Baru${arrow('pctNew')}</th>
                <th class="num sortable" data-sort="RETAINED">Retained${arrow('RETAINED')}</th>
                <th class="num sortable" data-sort="pctRet">% Retained${arrow('pctRet')}</th>
                <th class="num sortable" data-sort="REACTIVATED">Reactivated${arrow('REACTIVATED')}</th>
                <th class="num sortable" data-sort="pctRea">% React.${arrow('pctRea')}</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              ${lokRows.length ? lokRows.map(l => `
                <tr>
                  <td class="mono-id">${esc(l.kl)}</td>
                  <td><strong>${esc(l.lok)}</strong></td>
                  <td class="num"><strong>${fmtInt(l.total)}</strong></td>
                  <td class="num">${fmtInt(l.NEW)}</td>
                  <td class="num"><span class="badge badge-accent">${fmtPct(l.pctNew, 1)}</span></td>
                  <td class="num">${fmtInt(l.RETAINED)}</td>
                  <td class="num"><span class="badge badge-success">${fmtPct(l.pctRet, 1)}</span></td>
                  <td class="num">${fmtInt(l.REACTIVATED)}</td>
                  <td class="num"><span class="badge badge-warning">${fmtPct(l.pctRea, 1)}</span></td>
                  <td><button type="button" class="btn btn-sm" data-drill-cohlok="${esc(l.lok)}">Siswa</button></td>
                </tr>
              `).join('') : '<tr><td colspan="10"><div class="empty-state"><p>Tidak ada data pada filter ini.</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    CHARTS.renderStackedBar(document.getElementById('cohComposition'), [
      { label: 'Baru Daftar (New)', value: sNew.n, color: '#0E6B5E' },
      { label: 'Daftar Ulang (Retained)', value: sRet.n, color: '#2E6F9E' },
      { label: 'Reactivated (Angkatan <= 24)', value: sRea.n, color: '#B86B11' },
    ]);

    const yearsSorted = Object.keys(byYear).map(Number).sort((a, b) => a - b);
    const yearItems = yearsSorted.map(y => {
      const seg = y >= 2026 ? 'Baru Daftar' : (y === 2025 ? 'Daftar Ulang (Retained)' : 'Reactivated');
      const color = y >= 2026 ? '#0E6B5E' : (y === 2025 ? '#2E6F9E' : '#B86B11');
      return {
        label: String(y),
        title: `Angkatan ${y} (${seg})`,
        value: byYear[y],
        color,
        tooltip: `${fmtInt(byYear[y])} siswa (${fmtPct(total ? (byYear[y] / total) * 100 : 0, 1)})`,
      };
    });
    CHARTS.renderColoredBars(document.getElementById('cohYearChart'), yearItems);

    document.getElementById('cohLokSel').addEventListener('change', (e) => { state.cohortLok = e.target.value; renderCohort(main); });
    document.getElementById('cohSmtrSel').addEventListener('change', (e) => { state.cohortSmtr = e.target.value; renderCohort(main); });
    document.getElementById('cohBatalChk').addEventListener('change', (e) => { state.cohortIncludeBatal = e.target.checked; renderCohort(main); });

    main.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.cohortSort.key === k) state.cohortSort.dir = state.cohortSort.dir === 'asc' ? 'desc' : 'asc';
        else state.cohortSort = { key: k, dir: k === 'lok' ? 'asc' : 'desc' };
        renderCohort(main);
      });
    });

    main.querySelectorAll('[data-drill-seg]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.stuLok = state.cohortLok;
        state.stuSmtr = state.cohortSmtr;
        state.stuCohort = btn.dataset.drillSeg;
        state.stuBatal = state.cohortIncludeBatal ? 'SEMUA' : 'AKTIF';
        state.stuPage = 1;
        setRoute('students');
      });
    });

    main.querySelectorAll('[data-drill-cohlok]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.stuLok = btn.dataset.drillCohlok;
        state.stuCohort = 'ALL';
        state.stuBatal = state.cohortIncludeBatal ? 'SEMUA' : 'AKTIF';
        state.stuPage = 1;
        setRoute('students');
      });
    });

    document.getElementById('cohExportBtn').addEventListener('click', () => {
      const headers = ['KL', 'Lokasi', 'Total', 'Baru', 'Pct_Baru', 'Retained', 'Pct_Retained', 'Reactivated', 'Pct_Reactivated'];
      const out = lokRows.map(l => [l.kl, l.lok, l.total, l.NEW, l.pctNew.toFixed(1), l.RETAINED, l.pctRet.toFixed(1), l.REACTIVATED, l.pctRea.toFixed(1)]);
      downloadCSV('DASIS_Retensi_Kohort_per_Lokasi.csv', headers, out);
    });
  }

  // ==================== 4B. PROYEKSI TARGET ====================
  function renderForecast(main) {
    const ph = DATA.perhari;
    const all = DATA.allSmt;
    const win = state.forecastWindow;
    const horizon = state.forecastDays;
    const lastDate = ph.dates[ph.dates.length - 1];
    const targetEndDate = CHARTS.addDaysISO(lastDate, horizon);

    const calcEntity = (rec, series) => {
      const daily = series ? series.daily : [];
      const slice = daily.slice(Math.max(0, daily.length - win));
      const rate = slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
      const base = rec.ta2627 || 0;
      const target = rec.target || 0;
      const gapNow = Math.max(0, target - base);
      const reqRate = horizon > 0 ? gapNow / horizon : 0;
      const projEnd = Math.round(base + rate * horizon);
      const projPct = target > 0 ? (projEnd / target) * 100 : null;
      const projDiff = target > 0 ? projEnd - target : 0;
      let status = 'On Track';
      let badge = 'badge-success';
      if (projPct === null) { status = 'Tanpa Target'; badge = 'badge-neutral'; }
      else if (projPct < 85) { status = 'Berisiko'; badge = 'badge-danger'; }
      else if (projPct < 100) { status = 'Perlu Akselerasi'; badge = 'badge-warning'; }
      return { kode: rec.kode || 'ALL', nama: rec.nama, base, target, rate, reqRate, projEnd, projPct, projDiff, status, badge, daily };
    };

    const isAllWil = state.wilayahFilter === 'ALL';
    const focusRec = isAllWil ? all.total : (all.wilayah.find(w => w.kode === state.wilayahFilter) || all.total);
    const focusSeries = isAllWil ? ph.total : (ph.wilayah.find(w => w.kode === state.wilayahFilter) || ph.total);
    const focus = calcEntity(focusRec, focusSeries);

    let acc = 0;
    const actualCum = focus.daily.map(v => (acc += v));

    const rows = all.wilayah
      .filter(w => isAllWil || w.kode === state.wilayahFilter)
      .map(w => calcEntity(w, ph.wilayah.find(p => p.kode === w.kode)));

    const { key: sk, dir: sd } = state.forecastSort;
    rows.sort((a, b) => {
      const av = a[sk] ?? -Infinity;
      const bv = b[sk] ?? -Infinity;
      if (typeof av === 'string') return sd === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return sd === 'asc' ? av - bv : bv - av;
    });
    const arrow = (k) => sk === k ? (sd === 'asc' ? ' ▲' : ' ▼') : '';

    const onTrackCount = rows.filter(r => r.status === 'On Track').length;
    const riskCount = rows.filter(r => r.status === 'Berisiko').length;

    main.innerHTML = `
      <div class="notice notice-info">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
        <div>Proyeksi dihitung secara linear dari rata-rata pendaftar harian pada <strong>${win} hari terakhir</strong> (<code>PERHARI ALL 2627</code>) ditambah realisasi <code>ALL SMT</code> untuk horizon <strong>${horizon} hari</strong> ke depan (s.d. <strong>${fmtDateID(targetEndDate)}</strong>).</div>
      </div>

      <div class="toolbar-row">
        <div class="filter-group">
          <div class="segmented" role="group" aria-label="Jendela laju harian">
            ${[[30, 'Laju 30 Hr'], [60, 'Laju 60 Hr'], [90, 'Laju 90 Hr']].map(([v, l]) =>
              `<button type="button" data-fwin="${v}" class="${win === v ? 'active' : ''}">${l}</button>`
            ).join('')}
          </div>
          <div class="segmented" role="group" aria-label="Horizon proyeksi">
            ${[[60, '+60 Hr'], [90, '+90 Hr'], [180, '+180 Hr'], [218, 'Akhir TA (24 Jul)']].map(([v, l]) =>
              `<button type="button" data-fday="${v}" class="${horizon === v ? 'active' : ''}">${l}</button>`
            ).join('')}
          </div>
        </div>
        <button type="button" class="btn" id="fcExportBtn">Ekspor CSV</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Laju Saat Ini (${win} hr)</span>
          <span class="kpi-value">${fmtDec(focus.rate, 1)} /hr</span>
          <span class="kpi-meta">${esc(focus.nama)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Laju Dibutuhkan</span>
          <span class="kpi-value">${fmtDec(focus.reqRate, 1)} /hr</span>
          <span class="kpi-meta">Sisa ${fmtInt(Math.max(0, focus.target - focus.base))} siswa dalam ${horizon} hr</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Proyeksi Akhir (${fmtDateID(targetEndDate)})</span>
          <span class="kpi-value">${fmtInt(focus.projEnd)}</span>
          <span class="kpi-meta"><span class="badge ${focus.badge}">${focus.projPct !== null ? fmtPct(focus.projPct, 1) : 'N/A'}</span> ${signedInt(focus.projDiff)} vs target</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Status Wilayah</span>
          <span class="kpi-value">${onTrackCount} / ${rows.length}</span>
          <span class="kpi-meta">On Track | <span class="badge badge-danger">${riskCount} Berisiko</span></span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Kurva Realisasi & Proyeksi: ${esc(focus.nama)}</h2>
            <p class="panel-subtitle">Bandingkan jalur laju saat ini (biru putus-putus) terhadap jalur yang dibutuhkan (kuning) dan garis target (merah).</p>
          </div>
          <span class="badge ${focus.badge}">${esc(focus.status)}</span>
        </div>
        <div class="panel-body">
          <div class="chart-box" id="fcChartBox"></div>
          <div class="chart-legend">
            <div class="legend-item"><span class="legend-swatch" style="background:#0E6B5E"></span><span>Aktual Kumulatif</span></div>
            <div class="legend-item"><span class="legend-swatch" style="background:#2E6F9E"></span><span>Proyeksi Laju Saat Ini</span></div>
            <div class="legend-item"><span class="legend-swatch" style="background:#B86B11"></span><span>Jalur Dibutuhkan</span></div>
            <div class="legend-item"><span class="legend-swatch" style="background:#B42318"></span><span>Target TA 26/27</span></div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Proyeksi Pencapaian per Wilayah</h2>
            <p class="panel-subtitle">Klik baris wilayah untuk memfokuskan kurva proyeksi di atas.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Kode</th>
                <th class="sortable" data-sort="nama">Wilayah${arrow('nama')}</th>
                <th class="num sortable" data-sort="base">Aktual${arrow('base')}</th>
                <th class="num sortable" data-sort="target">Target${arrow('target')}</th>
                <th class="num sortable" data-sort="rate">Laju /hr${arrow('rate')}</th>
                <th class="num sortable" data-sort="reqRate">Butuh /hr${arrow('reqRate')}</th>
                <th class="num sortable" data-sort="projEnd">Proyeksi${arrow('projEnd')}</th>
                <th class="num sortable" data-sort="projPct">% Proyeksi${arrow('projPct')}</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr class="clickable" data-fc-wil="${esc(r.kode)}">
                  <td class="mono-id">${esc(r.kode)}</td>
                  <td><strong>${esc(r.nama)}</strong></td>
                  <td class="num">${fmtInt(r.base)}</td>
                  <td class="num">${fmtInt(r.target)}</td>
                  <td class="num">${fmtDec(r.rate, 1)}</td>
                  <td class="num">${fmtDec(r.reqRate, 1)}</td>
                  <td class="num"><strong>${fmtInt(r.projEnd)}</strong></td>
                  <td class="num"><span class="badge ${r.badge}">${r.projPct !== null ? fmtPct(r.projPct, 1) : 'N/A'}</span></td>
                  <td><span class="badge ${r.badge}">${esc(r.status)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    CHARTS.renderForecast(document.getElementById('fcChartBox'), {
      firstDate: ph.dates[0],
      actual: actualCum,
      base: focus.base,
      rate: focus.rate,
      target: focus.target,
      daysRemaining: horizon,
    });

    main.querySelectorAll('[data-fwin]').forEach(b => b.addEventListener('click', () => { state.forecastWindow = parseInt(b.dataset.fwin, 10); renderForecast(main); }));
    main.querySelectorAll('[data-fday]').forEach(b => b.addEventListener('click', () => { state.forecastDays = parseInt(b.dataset.fday, 10); renderForecast(main); }));
    main.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.forecastSort.key === k) state.forecastSort.dir = state.forecastSort.dir === 'asc' ? 'desc' : 'asc';
        else state.forecastSort = { key: k, dir: k === 'nama' ? 'asc' : 'asc' };
        renderForecast(main);
      });
    });
    main.querySelectorAll('[data-fc-wil]').forEach(tr => {
      tr.addEventListener('click', () => {
        const k = tr.dataset.fcWil;
        state.wilayahFilter = state.wilayahFilter === k ? 'ALL' : k;
        document.getElementById('globalWilayahFilter').value = state.wilayahFilter;
        renderForecast(main);
      });
    });
    document.getElementById('fcExportBtn').addEventListener('click', () => {
      const headers = ['Kode', 'Wilayah', 'Aktual', 'Target', 'Laju_Per_Hari', 'Butuh_Per_Hari', 'Proyeksi_Akhir', 'Pct_Proyeksi', 'Status'];
      const out = rows.map(r => [r.kode, r.nama, r.base, r.target, r.rate.toFixed(2), r.reqRate.toFixed(2), r.projEnd, r.projPct !== null ? r.projPct.toFixed(1) : 'N/A', r.status]);
      downloadCSV(`DASIS_Proyeksi_Target_${win}hr_${horizon}hr.csv`, headers, out);
    });
  }

  // ==================== 5C. SEKOLAH ASAL & PAKET BELAJAR ====================
  function renderSchools(main) {
    const all = getStudentObjects();
    const lokSet = [...new Set(all.map(s => s.lok))].sort();
    const q = state.schoolSearch.trim().toLowerCase();

    const rows = all.filter(s => {
      if (!state.schoolIncludeBatal && s.isBatal) return false;
      if (state.schoolLok !== 'ALL' && s.lok !== state.schoolLok) return false;
      if (state.schoolSmtr !== 'ALL' && s.smtr !== state.schoolSmtr) return false;
      return true;
    });

    const total = rows.length;
    const schoolMap = {};
    const pkgMap = {};

    rows.forEach(s => {
      const sk = s.sekolah || '(Tanpa Nama Sekolah)';
      if (!schoolMap[sk]) schoolMap[sk] = { nama: sk, count: 0, biaya: 0, bayar: 0, lunas: 0, baru: 0, lama: 0 };
      schoolMap[sk].count++;
      schoolMap[sk].biaya += s.jmlBiaya;
      schoolMap[sk].bayar += s.jmlBayar;
      if (s.typeBayar === 'LN') schoolMap[sk].lunas++;
      if (s.cohort === 'NEW') schoolMap[sk].baru++; else schoolMap[sk].lama++;

      const pk = s.idPaket || '(Tanpa ID Paket)';
      if (!pkgMap[pk]) pkgMap[pk] = { id: pk, count: 0, biaya: 0, paketSum: 0, diskon: 0, lunas: 0 };
      pkgMap[pk].count++;
      pkgMap[pk].biaya += s.jmlBiaya;
      pkgMap[pk].paketSum += s.biayaPaket;
      pkgMap[pk].diskon += s.biayaDiskon;
      if (s.typeBayar === 'LN') pkgMap[pk].lunas++;
    });

    let schools = Object.values(schoolMap).map(x => ({
      ...x,
      pct: total ? (x.count / total) * 100 : 0,
      pctLunas: x.count ? (x.lunas / x.count) * 100 : 0,
    }));
    let pkgs = Object.values(pkgMap).map(x => ({
      ...x,
      pct: total ? (x.count / total) * 100 : 0,
      avgPaket: x.count ? x.paketSum / x.count : 0,
      pctLunas: x.count ? (x.lunas / x.count) * 100 : 0,
    }));

    const topSchool = [...schools].sort((a, b) => b.count - a.count)[0];
    const topPkg = [...pkgs].sort((a, b) => b.count - a.count)[0];

    if (q) {
      schools = schools.filter(x => x.nama.toLowerCase().includes(q));
      pkgs = pkgs.filter(x => x.id.toLowerCase().includes(q));
    }

    const sortList = (arr, cfg) => arr.sort((a, b) => {
      const av = a[cfg.key] ?? 0;
      const bv = b[cfg.key] ?? 0;
      if (typeof av === 'string') return cfg.dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return cfg.dir === 'asc' ? av - bv : bv - av;
    });
    sortList(schools, state.schoolSort);
    sortList(pkgs, state.pkgSort);

    const sArrow = (k) => state.schoolSort.key === k ? (state.schoolSort.dir === 'asc' ? ' ▲' : ' ▼') : '';
    const pArrow = (k) => state.pkgSort.key === k ? (state.pkgSort.dir === 'asc' ? ' ▲' : ' ▼') : '';

    main.innerHTML = `
      <div class="notice notice-info">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
        <div>Analisis asal sekolah dan paket belajar diturunkan dari <code>CEK DASIS perLOK</code> (<strong>${esc(getFocusInfo().name)}</strong>). Klik tombol <strong>Siswa</strong> untuk melihat daftar siswa dari sekolah atau paket tertentu.</div>
      </div>

      <div class="toolbar-row">
        <div class="filter-group">
          <div class="search-wrap">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" class="input" id="schSearchInp" placeholder="Cari sekolah atau ID paket..." value="${esc(state.schoolSearch)}">
          </div>
          <select class="select" id="schLokSel" aria-label="Filter lokasi">
            <option value="ALL">Semua Lokasi (${lokSet.length})</option>
            ${lokSet.map(l => `<option value="${esc(l)}" ${state.schoolLok === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <select class="select" id="schSmtrSel" aria-label="Filter semester">
            <option value="ALL" ${state.schoolSmtr === 'ALL' ? 'selected' : ''}>Semua Semester</option>
            <option value="1" ${state.schoolSmtr === '1' ? 'selected' : ''}>Semester 1</option>
            <option value="2" ${state.schoolSmtr === '2' ? 'selected' : ''}>Semester 2</option>
          </select>
          <label class="check-label">
            <input type="checkbox" id="schBatalChk" ${state.schoolIncludeBatal ? 'checked' : ''}>
            <span>Sertakan siswa batal</span>
          </label>
        </div>
        <button type="button" class="btn" id="schExportBtn">Ekspor CSV</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Sekolah Asal Unik</span>
          <span class="kpi-value">${fmtInt(Object.keys(schoolMap).length)}</span>
          <span class="kpi-meta">Dari ${fmtInt(total)} siswa</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Sekolah Penyumbang #1</span>
          <span class="kpi-value" style="font-size:17px">${esc(topSchool ? topSchool.nama : '-')}</span>
          <span class="kpi-meta">${topSchool ? `${fmtInt(topSchool.count)} siswa (${fmtPct(topSchool.pct, 1)})` : '-'}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Paket Belajar Unik</span>
          <span class="kpi-value">${fmtInt(Object.keys(pkgMap).length)}</span>
          <span class="kpi-meta">Kode ID Paket aktif</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Paket Terlaris</span>
          <span class="kpi-value mono-id" style="font-size:17px">${esc(topPkg ? topPkg.id : '-')}</span>
          <span class="kpi-meta">${topPkg ? `${fmtInt(topPkg.count)} siswa (${fmtPct(topPkg.pct, 1)})` : '-'}</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">12 Sekolah Asal Terbanyak</h2>
            <p class="panel-subtitle">Klik batang sekolah untuk langsung membuka daftar siswanya di Data Siswa Detail.</p>
          </div>
        </div>
        <div class="panel-body chart-box" id="schTopChart"></div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Daftar Sekolah Asal (${fmtInt(schools.length)})</h2>
            <p class="panel-subtitle">Menampilkan 25 teratas sesuai urutan aktif. Gunakan pencarian untuk mencari sekolah spesifik.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-ssort="nama">Nama Sekolah${sArrow('nama')}</th>
                <th class="num sortable" data-ssort="count">Siswa${sArrow('count')}</th>
                <th class="num sortable" data-ssort="pct">% Porsi${sArrow('pct')}</th>
                <th class="num sortable" data-ssort="baru">Baru${sArrow('baru')}</th>
                <th class="num sortable" data-ssort="lama">Ret./Reac.${sArrow('lama')}</th>
                <th class="num sortable" data-ssort="biaya">Total Biaya${sArrow('biaya')}</th>
                <th class="num sortable" data-ssort="pctLunas">% Lunas${sArrow('pctLunas')}</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${schools.length ? schools.slice(0, 25).map(x => `
                <tr>
                  <td><strong>${esc(x.nama)}</strong></td>
                  <td class="num"><strong>${fmtInt(x.count)}</strong></td>
                  <td class="num">${fmtPct(x.pct, 1)}</td>
                  <td class="num">${fmtInt(x.baru)}</td>
                  <td class="num">${fmtInt(x.lama)}</td>
                  <td class="num">${fmtRp(x.biaya)}</td>
                  <td class="num">${fmtPct(x.pctLunas, 1)}</td>
                  <td><button type="button" class="btn btn-sm" data-drill-sch="${esc(x.nama)}">Siswa</button></td>
                </tr>
              `).join('') : '<tr><td colspan="8"><div class="empty-state"><p>Tidak ada sekolah yang cocok dengan pencarian.</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Kinerja Paket Belajar (${fmtInt(pkgs.length)} ID Paket)</h2>
            <p class="panel-subtitle">Kontribusi siswa, harga rata-rata paket, diskon, dan rasio pelunasan per paket.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-psort="id">ID Paket${pArrow('id')}</th>
                <th class="num sortable" data-psort="count">Siswa${pArrow('count')}</th>
                <th class="num sortable" data-psort="pct">% Porsi${pArrow('pct')}</th>
                <th class="num sortable" data-psort="avgPaket">Rata2 Harga Paket${pArrow('avgPaket')}</th>
                <th class="num sortable" data-psort="biaya">Total Biaya${pArrow('biaya')}</th>
                <th class="num sortable" data-psort="diskon">Total Diskon${pArrow('diskon')}</th>
                <th class="num sortable" data-psort="pctLunas">% Lunas${pArrow('pctLunas')}</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${pkgs.length ? pkgs.slice(0, 25).map(p => `
                <tr>
                  <td class="mono-id"><strong>${esc(p.id)}</strong></td>
                  <td class="num"><strong>${fmtInt(p.count)}</strong></td>
                  <td class="num">${fmtPct(p.pct, 1)}</td>
                  <td class="num">${fmtRp(p.avgPaket)}</td>
                  <td class="num">${fmtRp(p.biaya)}</td>
                  <td class="num">${fmtRp(p.diskon)}</td>
                  <td class="num">${fmtPct(p.pctLunas, 1)}</td>
                  <td><button type="button" class="btn btn-sm" data-drill-pkg="${esc(p.id)}">Siswa</button></td>
                </tr>
              `).join('') : '<tr><td colspan="8"><div class="empty-state"><p>Tidak ada paket yang cocok dengan pencarian.</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const top12 = [...schools].sort((a, b) => b.count - a.count).slice(0, 12);
    CHARTS.renderRankedBars(
      document.getElementById('schTopChart'),
      top12.map(x => ({
        label: x.nama,
        value: x.count,
        tooltip: `${fmtInt(x.count)} siswa (${fmtPct(x.pct, 1)}) | Total biaya: ${fmtRp(x.biaya)}`,
        rawName: x.nama,
      })),
      {
        autoScale: true,
        fixedColor: '#0E6B5E',
        valueSuffix: ' siswa',
        ariaLabel: 'Grafik 12 sekolah asal terbanyak',
        onClick: (it) => {
          state.stuSearch = it.rawName;
          state.stuLok = state.schoolLok;
          state.stuCohort = 'ALL';
          state.stuPage = 1;
          setRoute('students');
        },
      }
    );

    let schTimer;
    document.getElementById('schSearchInp').addEventListener('input', (e) => {
      state.schoolSearch = e.target.value;
      clearTimeout(schTimer);
      schTimer = setTimeout(() => {
        renderSchools(main);
        const inp = document.getElementById('schSearchInp');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }, 180);
    });
    document.getElementById('schLokSel').addEventListener('change', (e) => { state.schoolLok = e.target.value; renderSchools(main); });
    document.getElementById('schSmtrSel').addEventListener('change', (e) => { state.schoolSmtr = e.target.value; renderSchools(main); });
    document.getElementById('schBatalChk').addEventListener('change', (e) => { state.schoolIncludeBatal = e.target.checked; renderSchools(main); });

    main.querySelectorAll('[data-ssort]').forEach(th => th.addEventListener('click', () => {
      const k = th.dataset.ssort;
      if (state.schoolSort.key === k) state.schoolSort.dir = state.schoolSort.dir === 'asc' ? 'desc' : 'asc';
      else state.schoolSort = { key: k, dir: k === 'nama' ? 'asc' : 'desc' };
      renderSchools(main);
    }));
    main.querySelectorAll('[data-psort]').forEach(th => th.addEventListener('click', () => {
      const k = th.dataset.psort;
      if (state.pkgSort.key === k) state.pkgSort.dir = state.pkgSort.dir === 'asc' ? 'desc' : 'asc';
      else state.pkgSort = { key: k, dir: k === 'id' ? 'asc' : 'desc' };
      renderSchools(main);
    }));

    const drill = (qVal) => {
      state.stuSearch = qVal;
      state.stuLok = state.schoolLok;
      state.stuSmtr = state.schoolSmtr;
      state.stuCohort = 'ALL';
      state.stuBatal = state.schoolIncludeBatal ? 'SEMUA' : 'AKTIF';
      state.stuPage = 1;
      setRoute('students');
    };
    main.querySelectorAll('[data-drill-sch]').forEach(b => b.addEventListener('click', () => drill(b.dataset.drillSch)));
    main.querySelectorAll('[data-drill-pkg]').forEach(b => b.addEventListener('click', () => drill(b.dataset.drillPkg)));

    document.getElementById('schExportBtn').addEventListener('click', () => {
      const headers = ['Nama_Sekolah', 'Siswa', 'Pct_Porsi', 'Baru', 'Retained_Reactivated', 'Total_Biaya', 'Pct_Lunas'];
      const out = schools.map(x => [x.nama, x.count, x.pct.toFixed(1), x.baru, x.lama, x.biaya, x.pctLunas.toFixed(1)]);
      downloadCSV('DASIS_Sekolah_Asal.csv', headers, out);
    });
  }

  // ==================== 5D. KEGIATAN SEBAR BROSUR (SEBRO) ====================
  function renderBrosur(main) {
    const sb = DATA.sebarBrosur;
    if (!sb || !sb.campaigns || !sb.campaigns.length) {
      main.innerHTML = `
        <div class="panel"><div class="empty-state">
          <h3>Data Sebar Brosur belum tersedia</h3>
          <p>${sb && sb.meta && sb.meta.error ? esc(sb.meta.error) : 'Hubungkan spreadsheet Sebar Brosur di Code.gs atau unggah CSV Sebar Brosur di menu Upload & Kualitas Data.'}</p>
        </div></div>`;
      return;
    }

    const camps = sb.campaigns;
    const selCamp = state.brosurCampaign;
    const activeCamps = selCamp === 'ALL' ? camps : camps.filter(c => c.name === selCamp);

    // Build DASIS lookup by location code for Brosur/Siswa ratio
    const dasisByCode = {};
    (DATA.allSmt.cendanaLocations || []).forEach(l => { dasisByCode[l.kode] = l.ta2627 || 0; });

    const lokMap = {};
    activeCamps.forEach(c => {
      c.locations.forEach(l => {
        if (!lokMap[l.kode]) {
          lokMap[l.kode] = { area: l.area, kode: l.kode, nama: l.nama, diterima: 0, disebar: 0, petugas: 0, sisa: 0, dasis: dasisByCode[l.kode] || 0 };
        }
        lokMap[l.kode].diterima += l.diterima;
        lokMap[l.kode].disebar += l.disebar;
        lokMap[l.kode].petugas += l.petugas;
        lokMap[l.kode].sisa += l.sisa;
      });
    });

    const lokRows = Object.values(lokMap).map(l => ({
      ...l,
      pctSebar: l.diterima > 0 ? (l.disebar / l.diterima) * 100 : 0,
      ratioPerSiswa: l.dasis > 0 ? l.disebar / l.dasis : null,
    }));

    const totDiterima = lokRows.reduce((a, b) => a + b.diterima, 0);
    const totDisebar = lokRows.reduce((a, b) => a + b.disebar, 0);
    const totSisa = lokRows.reduce((a, b) => a + b.sisa, 0);
    const totPetugas = lokRows.reduce((a, b) => a + b.petugas, 0);
    const totDasis = lokRows.reduce((a, b) => a + b.dasis, 0);
    const pctTot = totDiterima > 0 ? (totDisebar / totDiterima) * 100 : 0;
    const avgRatio = totDasis > 0 ? totDisebar / totDasis : null;

    const { key: sk, dir: sd } = state.brosurSort;
    lokRows.sort((a, b) => {
      const av = a[sk] ?? -Infinity;
      const bv = b[sk] ?? -Infinity;
      if (typeof av === 'string') return sd === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return sd === 'asc' ? av - bv : bv - av;
    });
    const arrow = (k) => sk === k ? (sd === 'asc' ? ' ▲' : ' ▼') : '';

    main.innerHTML = `
      <div class="notice notice-info">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
        <div>Sumber: <strong>${esc(sb.meta.file)}</strong> (${camps.length} kampanye sebar brosur untuk <strong>${esc(getFocusInfo().name)}</strong>). Rasio <strong>Brosur / Siswa</strong> membandingkan total brosur disebar terhadap realisasi DASIS TA 26/27 tiap lokasi.</div>
      </div>

      <div class="toolbar-row">
        <div class="segmented" role="group" aria-label="Filter kampanye sebar brosur">
          <button type="button" data-bcamp="ALL" class="${selCamp === 'ALL' ? 'active' : ''}">Semua (${camps.length})</button>
          ${camps.map(c => `<button type="button" data-bcamp="${esc(c.name)}" class="${selCamp === c.name ? 'active' : ''}">${esc(c.name)}</button>`).join('')}
        </div>
        <button type="button" class="btn" id="brosurExportBtn">Ekspor CSV</button>
      </div>

      <div class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">Brosur Diterima</span>
          <span class="kpi-value">${fmtInt(totDiterima)}</span>
          <span class="kpi-meta">${selCamp === 'ALL' ? `Gabungan ${camps.length} kampanye` : `Kampanye ${esc(selCamp)}`}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Brosur Disebar</span>
          <span class="kpi-value">${fmtInt(totDisebar)}</span>
          <span class="kpi-meta"><span class="badge ${targetBadgeClass(pctTot)}">${fmtPct(pctTot, 1)}</span> realisasi sebar</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Sisa Brosur</span>
          <span class="kpi-value">${fmtInt(totSisa)}</span>
          <span class="kpi-meta">${totSisa < 0 ? 'Melebihi alokasi terima' : 'Stok belum tersebar'}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Rasio Brosur / Siswa</span>
          <span class="kpi-value">${avgRatio !== null ? fmtDec(avgRatio, 1) : 'N/A'}</span>
          <span class="kpi-meta">${fmtInt(totPetugas)} petugas-sesi | ${fmtInt(totDasis)} siswa</span>
        </div>
      </div>

      <div class="grid-two">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Perbandingan 5 Kampanye (Diterima vs Disebar)</h2>
              <p class="panel-subtitle">Perbandingan stok brosur yang diterima dan berhasil disebar per kampanye.</p>
            </div>
          </div>
          <div class="panel-body">
            <div class="chart-box" id="brosurCampChart"></div>
            <div class="chart-legend">
              <div class="legend-item"><span class="legend-swatch" style="background:#9FB0BE"></span><span>Diterima</span></div>
              <div class="legend-item"><span class="legend-swatch" style="background:#0E6B5E"></span><span>Disebar</span></div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">% Realisasi Sebar per Lokasi</h2>
              <p class="panel-subtitle">Garis putus-putus menandai acuan 85% realisasi sebar.</p>
            </div>
          </div>
          <div class="panel-body chart-box" id="brosurLokChart"></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Rincian Sebar Brosur per Lokasi (${lokRows.length} Lokasi)</h2>
            <p class="panel-subtitle">Klik judul kolom untuk mengurutkan berdasarkan realisasi sebar, sisa stok, atau rasio brosur per siswa.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Kode</th>
                <th class="sortable" data-bsort="nama">Lokasi${arrow('nama')}</th>
                <th class="num sortable" data-bsort="diterima">Diterima${arrow('diterima')}</th>
                <th class="num sortable" data-bsort="disebar">Disebar${arrow('disebar')}</th>
                <th class="num sortable" data-bsort="pctSebar">% Sebar${arrow('pctSebar')}</th>
                <th class="num sortable" data-bsort="sisa">Sisa${arrow('sisa')}</th>
                <th class="num sortable" data-bsort="petugas">Petugas${arrow('petugas')}</th>
                <th class="num sortable" data-bsort="dasis">DASIS 26/27${arrow('dasis')}</th>
                <th class="num sortable" data-bsort="ratioPerSiswa">Brosur/Siswa${arrow('ratioPerSiswa')}</th>
              </tr>
            </thead>
            <tbody>
              ${lokRows.map(l => `
                <tr>
                  <td class="mono-id">${esc(l.kode)}</td>
                  <td><strong>${esc(l.nama)}</strong></td>
                  <td class="num">${fmtInt(l.diterima)}</td>
                  <td class="num"><strong>${fmtInt(l.disebar)}</strong></td>
                  <td class="num"><span class="badge ${targetBadgeClass(l.pctSebar)}">${fmtPct(l.pctSebar, 1)}</span></td>
                  <td class="num">${fmtInt(l.sisa)}</td>
                  <td class="num">${fmtInt(l.petugas)}</td>
                  <td class="num">${fmtInt(l.dasis)}</td>
                  <td class="num">${l.ratioPerSiswa !== null ? fmtDec(l.ratioPerSiswa, 1) : 'N/A'}</td>
                </tr>
              `).join('')}
              <tr class="row-total">
                <td>-</td>
                <td>TOTAL</td>
                <td class="num">${fmtInt(totDiterima)}</td>
                <td class="num">${fmtInt(totDisebar)}</td>
                <td class="num"><span class="badge ${targetBadgeClass(pctTot)}">${fmtPct(pctTot, 1)}</span></td>
                <td class="num">${fmtInt(totSisa)}</td>
                <td class="num">${fmtInt(totPetugas)}</td>
                <td class="num">${fmtInt(totDasis)}</td>
                <td class="num">${avgRatio !== null ? fmtDec(avgRatio, 1) : 'N/A'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    CHARTS.renderGroupedBars(
      document.getElementById('brosurCampChart'),
      camps.map(c => ({ label: c.name, title: c.name, a: c.disebar, b: c.diterima }))
    );

    CHARTS.renderRankedBars(
      document.getElementById('brosurLokChart'),
      [...lokRows].sort((a, b) => b.pctSebar - a.pctSebar).map(l => ({
        label: l.nama,
        value: l.pctSebar,
        tooltip: `Disebar ${fmtInt(l.disebar)} / ${fmtInt(l.diterima)} (Sisa: ${fmtInt(l.sisa)})`,
      })),
      { refValue: 85, ariaLabel: 'Persentase realisasi sebar brosur per lokasi' }
    );

    main.querySelectorAll('[data-bcamp]').forEach(b => b.addEventListener('click', () => {
      state.brosurCampaign = b.dataset.bcamp;
      renderBrosur(main);
    }));
    main.querySelectorAll('[data-bsort]').forEach(th => th.addEventListener('click', () => {
      const k = th.dataset.bsort;
      if (state.brosurSort.key === k) state.brosurSort.dir = state.brosurSort.dir === 'asc' ? 'desc' : 'asc';
      else state.brosurSort = { key: k, dir: k === 'nama' ? 'asc' : 'desc' };
      renderBrosur(main);
    }));
    document.getElementById('brosurExportBtn').addEventListener('click', () => {
      const headers = ['Kode', 'Lokasi', 'Diterima', 'Disebar', 'Pct_Sebar', 'Sisa', 'Petugas', 'DASIS_2627', 'Brosur_Per_Siswa'];
      const out = lokRows.map(l => [l.kode, l.nama, l.diterima, l.disebar, l.pctSebar.toFixed(1), l.sisa, l.petugas, l.dasis, l.ratioPerSiswa !== null ? l.ratioPerSiswa.toFixed(1) : 'N/A']);
      downloadCSV(`DASIS_Sebar_Brosur_${selCamp}.csv`, headers, out);
    });
  }

  // ==================== 6. DATA SISWA DETAIL ====================
  function getFilteredStudents() {
    const all = getStudentObjects();
    const q = state.stuSearch.trim().toLowerCase();
    return all.filter(s => {
      if (state.stuBatal === 'AKTIF' && s.isBatal) return false;
      if (state.stuBatal === 'BATAL' && !s.isBatal) return false;
      if (state.stuLok !== 'ALL' && s.lok !== state.stuLok) return false;
      if (state.stuSmtr !== 'ALL' && s.smtr !== state.stuSmtr) return false;
      if (state.stuKls !== 'ALL' && s.klsNF !== state.stuKls) return false;
      if (state.stuType !== 'ALL' && s.typeBayar !== state.stuType) return false;
      if (state.stuJT === 'OVERDUE' && !(s.selisihJT !== null && s.selisihJT < 0)) return false;
      if (state.stuJT === 'BLM_JT' && !(s.selisihJT !== null && s.selisihJT >= 0)) return false;
      if (state.stuCohort !== 'ALL' && s.cohort !== state.stuCohort) return false;
      if (q) {
        const hay = `${s.nomorNF} ${s.namaSiswa} ${s.sekolah} ${s.idPaket} ${s.lok}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const { key, dir } = state.stuSort;
      const av = a[key] ?? '';
      const bv = b[key] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') return dir === 'asc' ? av - bv : bv - av;
      return dir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });
  }

  function renderStudents(main) {
    const all = getStudentObjects();
    const lokSet = [...new Set(all.map(s => s.lok))].sort();
    const klsSet = [...new Set(all.map(s => s.klsNF))].sort();
    const filtered = getFilteredStudents();
    const totalPages = Math.max(1, Math.ceil(filtered.length / state.stuPageSize));
    if (state.stuPage > totalPages) state.stuPage = totalPages;
    const start = (state.stuPage - 1) * state.stuPageSize;
    const pageRows = filtered.slice(start, start + state.stuPageSize);
    const arrow = (k) => state.stuSort.key === k ? (state.stuSort.dir === 'asc' ? ' ▲' : ' ▼') : '';

    main.innerHTML = `
      <div class="toolbar-row">
        <div class="filter-group" style="flex:1">
          <div class="search-wrap">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" class="input" id="stuSearchInp" placeholder="Cari NOMOR NF, nama, sekolah..." value="${esc(state.stuSearch)}">
          </div>
          <select class="select" id="stuLokSel" aria-label="Filter lokasi">
            <option value="ALL">Semua Lokasi</option>
            ${lokSet.map(l => `<option value="${esc(l)}" ${state.stuLok === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <select class="select" id="stuSmtrSel" aria-label="Filter semester">
            <option value="ALL" ${state.stuSmtr === 'ALL' ? 'selected' : ''}>Semua Smt</option>
            <option value="1" ${state.stuSmtr === '1' ? 'selected' : ''}>Smt 1</option>
            <option value="2" ${state.stuSmtr === '2' ? 'selected' : ''}>Smt 2</option>
          </select>
          <select class="select" id="stuKlsSel" aria-label="Filter kode kelas">
            <option value="ALL">Semua Kode</option>
            ${klsSet.map(k => `<option value="${esc(k)}" ${state.stuKls === k ? 'selected' : ''}>${esc(kodeLabel(k))}</option>`).join('')}
          </select>
          <select class="select" id="stuTypeSel" aria-label="Filter tipe bayar">
            <option value="ALL" ${state.stuType === 'ALL' ? 'selected' : ''}>Semua Tipe</option>
            <option value="LN" ${state.stuType === 'LN' ? 'selected' : ''}>LN (Lunas)</option>
            <option value="AG" ${state.stuType === 'AG' ? 'selected' : ''}>AG (Angsuran)</option>
            <option value="FR" ${state.stuType === 'FR' ? 'selected' : ''}>FR (Formulir)</option>
          </select>
          <select class="select" id="stuBatalSel" aria-label="Filter status aktif">
            <option value="AKTIF" ${state.stuBatal === 'AKTIF' ? 'selected' : ''}>Aktif saja</option>
            <option value="BATAL" ${state.stuBatal === 'BATAL' ? 'selected' : ''}>Batal saja</option>
            <option value="SEMUA" ${state.stuBatal === 'SEMUA' ? 'selected' : ''}>Aktif + Batal</option>
          </select>
          <select class="select" id="stuJTSel" aria-label="Filter jatuh tempo">
            <option value="ALL" ${state.stuJT === 'ALL' ? 'selected' : ''}>Semua JT</option>
            <option value="OVERDUE" ${state.stuJT === 'OVERDUE' ? 'selected' : ''}>Jatuh Tempo (&lt;0)</option>
            <option value="BLM_JT" ${state.stuJT === 'BLM_JT' ? 'selected' : ''}>Belum JT (&gt;=0)</option>
          </select>
          <select class="select" id="stuCohortSel" aria-label="Filter kohort">
            <option value="ALL" ${state.stuCohort === 'ALL' ? 'selected' : ''}>Semua Kohort</option>
            <option value="NEW" ${state.stuCohort === 'NEW' ? 'selected' : ''}>Baru Daftar (New)</option>
            <option value="RETAINED" ${state.stuCohort === 'RETAINED' ? 'selected' : ''}>Daftar Ulang (Retained)</option>
            <option value="REACTIVATED" ${state.stuCohort === 'REACTIVATED' ? 'selected' : ''}>Reactivated (&lt;=24)</option>
          </select>
        </div>
      </div>

      <div class="toolbar-row">
        <div class="filter-group">
          <label class="check-label">
            <input type="checkbox" id="stuMaskChk" ${state.stuMaskPII ? 'checked' : ''}>
            <span>Sembunyikan nama siswa (PII mask)</span>
          </label>
          <button type="button" class="btn btn-sm" id="stuResetBtn">Reset Filter</button>
        </div>
        <div class="filter-group">
          <span class="panel-subtitle tabular" id="stuCountInfo">Menampilkan <strong>${fmtInt(filtered.length)}</strong> dari ${fmtInt(all.length)} baris</span>
          <button type="button" class="btn btn-primary" id="stuExportBtn">Ekspor CSV</button>
        </div>
      </div>

      <div class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-sort="tglDaftar">Tanggal${arrow('tglDaftar')}</th>
                <th>NOMOR NF</th>
                <th class="sortable" data-sort="namaSiswa">Nama Siswa${arrow('namaSiswa')}</th>
                <th>Lokasi</th>
                <th>KLS</th>
                <th>Smt</th>
                <th>Tipe</th>
                <th class="num sortable" data-sort="jmlBiaya">JML Biaya${arrow('jmlBiaya')}</th>
                <th class="num sortable" data-sort="jmlBayar">JML Bayar${arrow('jmlBayar')}</th>
                <th class="num sortable" data-sort="tagihan">Tagihan${arrow('tagihan')}</th>
                <th class="num sortable" data-sort="selisihJT">JT${arrow('selisihJT')}</th>
              </tr>
            </thead>
            <tbody id="stuTbody">
              ${pageRows.length ? pageRows.map(s => `
                <tr class="clickable" data-stu-idx="${s.idx}">
                  <td>${fmtDateID(s.tglDaftar)}</td>
                  <td class="mono-id">${esc(s.nomorNF)}</td>
                  <td>${esc(maskName(s.namaSiswa))}${s.isBatal ? ' <span class="badge badge-danger">Batal</span>' : ''}</td>
                  <td>${esc(s.lok)}</td>
                  <td><span class="badge badge-neutral">${esc(s.klsNF)}</span></td>
                  <td>${esc(s.smtr)}</td>
                  <td><span class="badge ${s.typeBayar === 'LN' ? 'badge-success' : (s.typeBayar === 'AG' ? 'badge-warning' : 'badge-neutral')}">${esc(s.typeBayar)}</span></td>
                  <td class="num">${fmtInt(s.jmlBiaya)}</td>
                  <td class="num">${fmtInt(s.jmlBayar)}</td>
                  <td class="num">${fmtInt(s.tagihan)}</td>
                  <td class="num">${s.selisihJT !== null ? `<span class="badge ${s.selisihJT < 0 ? 'badge-danger' : 'badge-neutral'}">${fmtInt(s.selisihJT)}</span>` : '-'}</td>
                </tr>
              `).join('') : '<tr><td colspan="11"><div class="empty-state"><h3>Tidak ada data yang cocok</h3><p>Ubah kata kunci pencarian atau tekan Reset Filter untuk menampilkan kembali semua siswa.</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="pagination">
          <div id="stuPageInfo">Halaman <strong>${state.stuPage}</strong> dari <strong>${totalPages}</strong></div>
          <div class="filter-group">
            <select class="select" id="stuPageSizeSel" style="height:30px;font-size:12px" aria-label="Baris per halaman">
              ${[25, 50, 100].map(n => `<option value="${n}" ${state.stuPageSize === n ? 'selected' : ''}>${n} / hal</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm" id="stuPrev" ${state.stuPage <= 1 ? 'disabled' : ''}>Sebelumnya</button>
            <button type="button" class="btn btn-sm" id="stuNext" ${state.stuPage >= totalPages ? 'disabled' : ''}>Berikutnya</button>
          </div>
        </div>
      </div>
    `;

    const refreshStudentTable = () => {
      const f = getFilteredStudents();
      const tp = Math.max(1, Math.ceil(f.length / state.stuPageSize));
      if (state.stuPage > tp) state.stuPage = tp;
      const st = (state.stuPage - 1) * state.stuPageSize;
      const pr = f.slice(st, st + state.stuPageSize);
      const tb = document.getElementById('stuTbody');
      const ci = document.getElementById('stuCountInfo');
      const pi = document.getElementById('stuPageInfo');
      const prevB = document.getElementById('stuPrev');
      const nextB = document.getElementById('stuNext');
      if (ci) ci.innerHTML = `Menampilkan <strong>${fmtInt(f.length)}</strong> dari ${fmtInt(all.length)} baris`;
      if (pi) pi.innerHTML = `Halaman <strong>${state.stuPage}</strong> dari <strong>${tp}</strong>`;
      if (prevB) prevB.disabled = state.stuPage <= 1;
      if (nextB) nextB.disabled = state.stuPage >= tp;
      if (tb) {
        tb.innerHTML = pr.length ? pr.map(s => `
          <tr class="clickable" data-stu-idx="${s.idx}">
            <td>${fmtDateID(s.tglDaftar)}</td>
            <td class="mono-id">${esc(s.nomorNF)}</td>
            <td>${esc(maskName(s.namaSiswa))}${s.isBatal ? ' <span class="badge badge-danger">Batal</span>' : ''}</td>
            <td>${esc(s.lok)}</td>
            <td><span class="badge badge-neutral">${esc(s.klsNF)}</span></td>
            <td>${esc(s.smtr)}</td>
            <td><span class="badge ${s.typeBayar === 'LN' ? 'badge-success' : (s.typeBayar === 'AG' ? 'badge-warning' : 'badge-neutral')}">${esc(s.typeBayar)}</span></td>
            <td class="num">${fmtInt(s.jmlBiaya)}</td>
            <td class="num">${fmtInt(s.jmlBayar)}</td>
            <td class="num">${fmtInt(s.tagihan)}</td>
            <td class="num">${s.selisihJT !== null ? `<span class="badge ${s.selisihJT < 0 ? 'badge-danger' : 'badge-neutral'}">${fmtInt(s.selisihJT)}</span>` : '-'}</td>
          </tr>
        `).join('') : '<tr><td colspan="11"><div class="empty-state"><h3>Tidak ada data yang cocok</h3><p>Ubah kata kunci pencarian atau tekan Reset Filter untuk menampilkan kembali semua siswa.</p></div></td></tr>';
        tb.querySelectorAll('[data-stu-idx]').forEach(tr => {
          tr.addEventListener('click', () => openStudentDrawer(all[parseInt(tr.dataset.stuIdx, 10)]));
        });
      }
    };

    let stuSearchTimer;
    const searchEl = document.getElementById('stuSearchInp');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        state.stuSearch = e.target.value;
        state.stuPage = 1;
        clearTimeout(stuSearchTimer);
        stuSearchTimer = setTimeout(refreshStudentTable, 120);
      });
    }

    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', (e) => {
        state[key] = e.target.value;
        state.stuPage = 1;
        refreshStudentTable();
      });
    };
    bind('stuLokSel', 'stuLok');
    bind('stuSmtrSel', 'stuSmtr');
    bind('stuKlsSel', 'stuKls');
    bind('stuTypeSel', 'stuType');
    bind('stuBatalSel', 'stuBatal');
    bind('stuJTSel', 'stuJT');
    bind('stuCohortSel', 'stuCohort');

    document.getElementById('stuMaskChk').addEventListener('change', (e) => { state.stuMaskPII = e.target.checked; renderStudents(main); });
    document.getElementById('stuPageSizeSel').addEventListener('change', (e) => { state.stuPageSize = parseInt(e.target.value, 10); state.stuPage = 1; renderStudents(main); });
    document.getElementById('stuPrev').addEventListener('click', () => { state.stuPage--; renderStudents(main); });
    document.getElementById('stuNext').addEventListener('click', () => { state.stuPage++; renderStudents(main); });
    document.getElementById('stuResetBtn').addEventListener('click', () => {
      state.stuSearch = ''; state.stuLok = 'ALL'; state.stuSmtr = 'ALL'; state.stuKls = 'ALL';
      state.stuType = 'ALL'; state.stuBatal = 'AKTIF'; state.stuJT = 'ALL'; state.stuCohort = 'ALL'; state.stuPage = 1;
      renderStudents(main);
    });

    main.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.stuSort.key === k) state.stuSort.dir = state.stuSort.dir === 'asc' ? 'desc' : 'asc';
        else state.stuSort = { key: k, dir: k === 'tagihan' || k === 'jmlBiaya' || k === 'jmlBayar' ? 'desc' : 'asc' };
        renderStudents(main);
      });
    });

    main.querySelectorAll('[data-stu-idx]').forEach(tr => {
      tr.addEventListener('click', () => openStudentDrawer(all[parseInt(tr.dataset.stuIdx, 10)]));
    });

    document.getElementById('stuExportBtn').addEventListener('click', () => {
      const headers = ['Tanggal', 'KL', 'Lokasi', 'ID_Paket', 'Semester', 'Nomor_NF', 'Nama_Siswa', 'KLS_NF', 'Sekolah', 'Biaya_Formulir', 'Biaya_Paket', 'Diskon', 'JML_Biaya', 'JML_Bayar', 'Tagihan', 'Type_Bayar', 'Batal', 'Terakhir_Bayar', 'Selisih_JT'];
      const rows = filtered.map(s => [
        fmtDateID(s.tglDaftar), s.kl, s.lok, s.idPaket, s.smtr, s.nomorNF, maskName(s.namaSiswa), s.klsNF, s.sekolah,
        s.biayaFormulir, s.biayaPaket, s.biayaDiskon, s.jmlBiaya, s.jmlBayar, s.tagihan, s.typeBayar, s.isBatal ? '1' : '', fmtDateID(s.terakhirBayar), s.selisihJT ?? ''
      ]);
      downloadCSV('DASIS_Data_Siswa_Terfilter.csv', headers, rows);
    });
  }

  function openStudentDrawer(s) {
    if (!s) return;
    document.getElementById('drawerTitle').textContent = maskName(s.namaSiswa);
    document.getElementById('drawerSubtitle').textContent = `${s.nomorNF} | ${s.idPaket}`;
    const diff = s.biayaFormulir + s.biayaPaket - s.biayaDiskon - s.jmlBiaya;
    document.getElementById('drawerBody').innerHTML = `
      <div class="filter-group">
        <span class="badge ${s.isBatal ? 'badge-danger' : 'badge-success'}">${s.isBatal ? 'SISWA BATAL' : 'AKTIF'}</span>
        ${cohortBadgeHTML(s.cohort)}
        <span class="badge ${s.typeBayar === 'LN' ? 'badge-success' : 'badge-warning'}">Tipe: ${esc(s.typeBayar)}</span>
        <span class="badge badge-neutral">Kode: ${esc(kodeLabel(s.klsNF))}</span>
      </div>
      <div class="kv-grid">
        <div class="kv-label">Status Kohort</div><div class="kv-val">${esc(s.cohortLabel)} (Angkatan ${s.cohortYear})</div>
        <div class="kv-label">Lokasi / Kode</div><div class="kv-val">${esc(s.lok)} (${esc(s.kl)})</div>
        <div class="kv-label">Sekolah</div><div class="kv-val">${esc(s.sekolah)}</div>
        <div class="kv-label">Semester</div><div class="kv-val">Semester ${esc(s.smtr)}</div>
        <div class="kv-label">Tanggal Daftar</div><div class="kv-val">${fmtDateID(s.tglDaftar)}</div>
        <div class="kv-label">Terakhir Bayar</div><div class="kv-val">${fmtDateID(s.terakhirBayar)}</div>
        <div class="kv-label">Selisih Jatuh Tempo</div><div class="kv-val">${s.selisihJT !== null ? `${fmtInt(s.selisihJT)} hari ${s.selisihJT < 0 ? '(Jatuh Tempo)' : '(Belum JT)'}` : 'Tidak ada / Lunas'}</div>
      </div>
      <div class="panel">
        <div class="panel-header"><h3 class="panel-title">Rincian Biaya</h3></div>
        <div class="panel-body">
          <div class="kv-grid">
            <div class="kv-label">Biaya Formulir</div><div class="kv-val" style="text-align:right">${fmtRp(s.biayaFormulir)}</div>
            <div class="kv-label">Biaya Paket</div><div class="kv-val" style="text-align:right">${fmtRp(s.biayaPaket)}</div>
            <div class="kv-label">Biaya Diskon</div><div class="kv-val" style="text-align:right">- ${fmtRp(s.biayaDiskon)}</div>
            <div class="kv-label">Jumlah Biaya</div><div class="kv-val" style="text-align:right">${fmtRp(s.jmlBiaya)}</div>
            <div class="kv-label">Sudah Dibayar</div><div class="kv-val" style="text-align:right;color:var(--success)">${fmtRp(s.jmlBayar)}</div>
            <div class="kv-label">Sisa Tagihan</div><div class="kv-val" style="text-align:right;color:${s.tagihan > 0 ? 'var(--danger)' : 'var(--ink-primary)'}">${fmtRp(s.tagihan)}</div>
          </div>
          ${diff !== 0 ? `<div class="notice notice-warning" style="margin-top:12px">Selisih hitung nominal terdeteksi sebesar ${fmtRp(Math.abs(diff))} dibanding kolom JML BIAYA sumber.</div>` : ''}
        </div>
      </div>
    `;
    document.getElementById('drawerOverlay').classList.add('open');
  }

  // ==================== 7. UPLOAD & KUALITAS DATA ====================
  function renderAdmin(main) {
    const dq = DATA.dataQuality;
    main.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Rekonsiliasi Lintas File CSV</h2>
            <p class="panel-subtitle">Perbandingan angka total dari 6 file sumber yang dimuat saat ini.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Sumber</th><th>Cakupan</th><th class="num">Total Siswa</th><th>Catatan</th></tr>
            </thead>
            <tbody>
              ${dq.reconciliation.map(r => `
                <tr>
                  <td class="wrap-cell"><strong>${esc(r.sumber)}</strong></td>
                  <td>${esc(r.cakupan)}</td>
                  <td class="num"><strong>${fmtInt(r.jumlah)}</strong></td>
                  <td class="wrap-cell">${esc(r.catatan)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid-two">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Upload & Validasi CSV (${state.serverMode ? 'Permanen ke ' + state.dbMode.toUpperCase() : 'Live Sesi'})</h2>
              <p class="panel-subtitle">${state.serverMode ? 'Mendukung seluruh 6 jenis CSV (ALL SMT, SMT 1, SMT 2, Capaian Target, PERHARI, CEK DASIS).' : 'Unggah file CSV CEK DASIS perLOK untuk mengganti data siswa di sesi browser ini.'}</p>
            </div>
          </div>
          <div class="panel-body">
            ${state.serverMode && state.user && !state.user.canUpload ? `
              <div class="notice notice-warning"><div>Akun dengan role <strong>${esc(state.user.role)}</strong> hanya memiliki akses baca. Hubungi Super Admin untuk unggah CSV.</div></div>
            ` : `
              ${state.serverMode ? `
                <div style="margin-bottom:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <label for="uploadTypeSel" style="font-size:12.5px;font-weight:600;color:var(--ink-secondary)">Jenis CSV:</label>
                  <select class="select" id="uploadTypeSel" style="height:32px;font-size:12.5px">
                    <option value="auto" ${state.uploadType === 'auto' ? 'selected' : ''}>Deteksi Otomatis (6 tipe)</option>
                    <option value="allSmt" ${state.uploadType === 'allSmt' ? 'selected' : ''}>ALL SMT (84 kolom)</option>
                    <option value="smt1" ${state.uploadType === 'smt1' ? 'selected' : ''}>SMT 1 (103 kolom)</option>
                    <option value="smt2" ${state.uploadType === 'smt2' ? 'selected' : ''}>SMT 2 (103 kolom)</option>
                    <option value="capaianTarget" ${state.uploadType === 'capaianTarget' ? 'selected' : ''}>Capaian Target (12 kolom)</option>
                    <option value="perhari" ${state.uploadType === 'perhari' ? 'selected' : ''}>PERHARI ALL (552 kolom)</option>
                    <option value="cekDasis" ${state.uploadType === 'cekDasis' ? 'selected' : ''}>CEK DASIS perLOK (19 kolom)</option>
                  </select>
                </div>
              ` : ''}
              <label class="dropzone" id="csvDropzone" for="csvFileInput">
                <input type="file" id="csvFileInput" accept=".csv,text/csv">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#0E6B5E" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:8px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                <strong style="display:block;margin-bottom:4px;color:var(--ink-primary)">Pilih atau seret file CSV ke sini</strong>
                <span style="font-size:12.5px;color:var(--ink-secondary)">${state.serverMode ? 'File mentah diarsipkan di storage/uploads/ dan diproses ke SQLite' : 'Mendukung format header 19 kolom CEK DASIS perLOK (UTF-8, pemisah koma)'}</span>
              </label>
              <div id="uploadPreviewBox" style="margin-top:12px">
                ${state.uploadPreview ? `
                  <div class="notice ${state.uploadPreview.error ? 'notice-danger' : 'notice-info'}">
                    <div>
                      <strong>${esc(state.uploadPreview.fileName)}</strong><br>
                      ${esc(state.uploadPreview.message)}
                      ${!state.uploadPreview.error ? `<div style="margin-top:8px"><button type="button" class="btn btn-primary btn-sm" id="commitUploadBtn" ${state.uploadBusy ? 'disabled' : ''}>${state.uploadBusy ? 'Menyimpan...' : (state.serverMode ? 'Simpan ke Database' : 'Terapkan ke Dashboard')}</button></div>` : ''}
                    </div>
                  </div>
                ` : ''}
              </div>
            `}
            ${state.uploadLogs.length ? `
              <div style="margin-top:12px;font-size:12px;color:var(--ink-secondary)">
                <strong>Riwayat upload database:</strong>
                ${state.uploadLogs.slice(0, 6).map(h => `<div>${esc(h.created_at.slice(0, 16).replace('T', ' '))} | <strong>${esc(h.dataset_key)}</strong> | ${esc(h.file_name)} (${fmtInt(h.row_count)} baris, oleh ${esc(h.uploaded_by)})</div>`).join('')}
              </div>
            ` : (state.uploadHistory.length ? `
              <div style="margin-top:12px;font-size:12px;color:var(--ink-secondary)">
                <strong>Riwayat sesi:</strong>
                ${state.uploadHistory.map(h => `<div>${esc(h)}</div>`).join('')}
              </div>
            ` : '')}
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Daftar Temuan Kualitas Data (${dq.issues.length})</h2>
              <p class="panel-subtitle">Anomali otomatis yang terdeteksi saat normalisasi dataset.</p>
            </div>
          </div>
          <div class="alert-list">
            ${dq.issues.map(it => `
              <div class="alert-row" style="align-items:flex-start">
                <div>
                  <div class="alert-title">${esc(it.judul)}</div>
                  <div class="alert-desc">${esc(it.detail)}</div>
                </div>
                <span class="badge ${it.severity === 'Tinggi' ? 'badge-danger' : (it.severity === 'Sedang' ? 'badge-warning' : 'badge-neutral')}">${esc(it.severity)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      ${state.serverMode && state.user && state.user.role === 'super_admin' ? `
      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Kelola Akun Pengguna (Admin Master)</h2>
            <p class="panel-subtitle">Tambah akun baru, ubah password (isi username yang sudah ada), atau hapus akun non-master.</p>
          </div>
        </div>
        <div class="panel-body">
          <form id="userMgmtForm" class="filter-group" style="margin-bottom:14px">
            <input type="text" class="input" id="umUsername" placeholder="Username (mis. kepala_bogor)" required style="min-width:170px">
            <input type="text" class="input" id="umDisplay" placeholder="Nama Tampilan" required style="min-width:170px">
            <input type="password" class="input" id="umPassword" placeholder="Password (min. 6)" required style="min-width:150px">
            <select class="select" id="umRole" aria-label="Role akun">
              <option value="nasional">nasional (Semua Wilayah)</option>
              <option value="kepala_wilayah">kepala_wilayah (1 Wilayah)</option>
              <option value="keuangan">keuangan</option>
              <option value="super_admin">super_admin (Admin Master)</option>
            </select>
            <input type="text" class="input" id="umWilayah" placeholder="Kode Wilayah (mis. 461)" style="width:155px">
            <button type="submit" class="btn btn-primary">Simpan Akun</button>
          </form>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Username</th><th>Nama Tampilan</th><th>Role</th><th>Kode Wilayah</th><th>Aksi</th></tr>
              </thead>
              <tbody>
                ${state.users.map(u => `
                  <tr>
                    <td class="mono-id"><strong>${esc(u.username)}</strong></td>
                    <td>${esc(u.display_name || u.displayName || '')}</td>
                    <td><span class="badge ${u.role === 'super_admin' ? 'badge-accent' : 'badge-neutral'}">${esc(u.role)}</span></td>
                    <td class="mono-id">${esc(u.wilayah_kode || '-')}</td>
                    <td>${u.username === 'masteradmin' || (state.user && u.username === state.user.username)
                      ? '<span class="panel-subtitle">Terkunci</span>'
                      : `<button type="button" class="btn btn-sm" data-del-user="${esc(u.username)}">Hapus</button>`}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      ` : ''}

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Master Label Kode Kategori Siswa (V sampai Q)</h2>
            <p class="panel-subtitle">Saat ini tidak ada arti resmi. Anda dapat mengisi label opsional kapan saja; perubahan disimpan di browser dan langsung dipakai di grafik.</p>
          </div>
          <div class="filter-group">
            <button type="button" class="btn btn-sm" id="resetKodeLabelsBtn">Reset Kosong</button>
            <button type="button" class="btn btn-primary btn-sm" id="saveKodeLabelsBtn">Simpan Label</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Kode</th><th class="num">TA 26/27 (ALL)</th><th class="num">TA 25/26 (ALL)</th><th>Label Kustom (Opsional)</th></tr>
              </thead>
              <tbody>
                ${DATA.codes.map(c => `
                  <tr>
                    <td><strong>${c}</strong></td>
                    <td class="num">${fmtInt(DATA.allSmt.total.b26[c])}</td>
                    <td class="num">${fmtInt(DATA.allSmt.total.b25[c])}</td>
                    <td><input type="text" class="input" style="height:30px;width:100%;max-width:300px" data-kode-inp="${c}" value="${esc(state.kodeLabels[c] || '')}" placeholder="Belum ada label resmi"></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Upload CSV handler
    const uploadTypeSel = document.getElementById('uploadTypeSel');
    if (uploadTypeSel) uploadTypeSel.addEventListener('change', (e) => { state.uploadType = e.target.value; });

    const fileInp = document.getElementById('csvFileInput');
    const dz = document.getElementById('csvDropzone');
    const handleFile = (file) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const rawText = String(reader.result || '').replace(/^\uFEFF/, '');
        const rows = parseCSVClient(rawText);
        if (state.serverMode) {
          if (rows.length < 3) {
            state.uploadPreview = { error: true, fileName: file.name, message: 'File CSV kosong atau terlalu pendek.' };
          } else {
            state.uploadPreview = {
              error: false,
              fileName: file.name,
              rawText,
              message: `Siap unggah ke server (${fmtInt(rows.length)} baris, ${rows[0]?.length || 0} kolom). Jenis: ${state.uploadType === 'auto' ? 'Deteksi otomatis' : state.uploadType}.`,
            };
          }
          renderAdmin(main);
          return;
        }
        if (rows.length < 3 || rows[1].length < 19) {
          state.uploadPreview = { error: true, fileName: file.name, message: `Format tidak sesuai. Terdeteksi ${rows.length} baris dan ${rows[1]?.length || 0} kolom (diharapkan minimal 19 kolom CEK DASIS perLOK).` };
        } else {
          const parsed = [];
          let bad = 0;
          for (let i = 2; i < rows.length; i++) {
            const r = rows[i];
            if (r.length < 19 || !String(r[5]).trim()) { bad++; continue; }
            const toI = s => parseInt(String(s || '0').replace(/\./g, ''), 10) || 0;
            const toISO = d => { const m = String(d || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
            const rawJT = String(r[18] || '').trim();
            parsed.push([
              toISO(r[0]), String(r[1]).trim(), String(r[2]).trim(), String(r[3]).trim(), String(r[4]).trim(),
              String(r[5]).trim(), String(r[6]).trim(), String(r[7]).trim(), String(r[8]).trim(),
              toI(r[9]), toI(r[10]), toI(r[11]), toI(r[12]), toI(r[13]), toI(r[14]),
              String(r[15]).trim(), String(r[16]).trim() !== '', toISO(r[17]), rawJT === '' ? null : parseFloat(rawJT.replace(/\./g, '').replace(',', '.')),
            ]);
          }
          state.uploadPreview = {
            error: false,
            fileName: file.name,
            parsed,
            message: `Siap impor: ${fmtInt(parsed.length)} baris valid, ${fmtInt(bad)} baris dilewati.`,
          };
        }
        renderAdmin(main);
      };
      reader.readAsText(file, 'utf-8');
    };

    if (fileInp && dz) {
      fileInp.addEventListener('change', (e) => handleFile(e.target.files[0]));
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('dragover'); handleFile(e.dataTransfer.files[0]); });
    }

    const commitBtn = document.getElementById('commitUploadBtn');
    if (commitBtn) {
      commitBtn.addEventListener('click', async () => {
        if (state.serverMode) {
          state.uploadBusy = true;
          renderAdmin(main);
          try {
            const resp = await fetch('/api/upload', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: state.uploadType,
                fileName: state.uploadPreview.fileName,
                csvText: state.uploadPreview.rawText,
              }),
            });
            const json = await resp.json();
            if (!resp.ok) throw new Error(json.error || 'Gagal mengunggah CSV.');
            applyServerBootstrap(json.bootstrap);
            state.uploadPreview = null;
            showToast(`Dataset ${json.datasetKey} tersimpan permanen (${fmtInt(json.rowCount)} baris).`);
          } catch (err) {
            state.uploadPreview = { error: true, fileName: state.uploadPreview?.fileName || 'upload.csv', message: err.message };
          } finally {
            state.uploadBusy = false;
            renderAdmin(main);
          }
          return;
        }
        DATA.cekDasis.rows = state.uploadPreview.parsed;
        state.uploadHistory.unshift(`${new Date().toLocaleTimeString('id-ID')} - ${state.uploadPreview.fileName} (${fmtInt(state.uploadPreview.parsed.length)} baris)`);
        state.uploadPreview = null;
        showToast('Data siswa berhasil diperbarui di sesi ini.');
        renderAdmin(main);
      });
    }

    const canEditLabels = !state.serverMode || (state.user && state.user.canEditLabels);
    if (!canEditLabels) {
      main.querySelectorAll('[data-kode-inp]').forEach(inp => { inp.disabled = true; });
      const sb = document.getElementById('saveKodeLabelsBtn');
      const rb = document.getElementById('resetKodeLabelsBtn');
      if (sb) sb.disabled = true;
      if (rb) rb.disabled = true;
    }

    document.getElementById('saveKodeLabelsBtn').addEventListener('click', async () => {
      if (!canEditLabels) return;
      main.querySelectorAll('[data-kode-inp]').forEach(inp => {
        const v = inp.value.trim();
        if (v) state.kodeLabels[inp.dataset.kodeInp] = v;
        else delete state.kodeLabels[inp.dataset.kodeInp];
      });
      if (state.serverMode) {
        const resp = await fetch('/api/kode-labels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ labels: state.kodeLabels }),
        });
        if (resp.ok) showToast('Label kode disimpan ke database.');
        else showToast('Gagal menyimpan label kode.');
      } else {
        saveKodeLabels();
        showToast('Label kode berhasil disimpan.');
      }
    });

    document.getElementById('resetKodeLabelsBtn').addEventListener('click', async () => {
      if (!canEditLabels) return;
      state.kodeLabels = {};
      if (state.serverMode) {
        await fetch('/api/kode-labels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ labels: {} }),
        });
      } else {
        saveKodeLabels();
      }
      showToast('Semua label kode dikembalikan kosong.');
      renderAdmin(main);
    });

    const umForm = document.getElementById('userMgmtForm');
    if (umForm) {
      umForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const resp = await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: document.getElementById('umUsername').value.trim(),
              displayName: document.getElementById('umDisplay').value.trim(),
              password: document.getElementById('umPassword').value,
              role: document.getElementById('umRole').value,
              wilayahKode: document.getElementById('umWilayah').value.trim(),
            }),
          });
          const json = await resp.json();
          if (!resp.ok) throw new Error(json.error || 'Gagal menyimpan akun.');
          state.users = json.users || state.users;
          showToast('Akun pengguna berhasil disimpan.');
          renderAdmin(main);
        } catch (err) {
          showToast(err.message);
        }
      });
    }
    main.querySelectorAll('[data-del-user]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const uname = btn.dataset.delUser;
        try {
          const resp = await fetch('/api/users', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: uname }),
          });
          const json = await resp.json();
          if (!resp.ok) throw new Error(json.error || 'Gagal menghapus akun.');
          state.users = json.users || state.users;
          showToast(`Akun ${uname} dihapus.`);
          renderAdmin(main);
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }

  function parseCSVClient(text) {
    const rows = []; let row = []; let field = ''; let inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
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

  function downloadCSV(filename, headers, rows) {
    const csvCell = (v) => {
      const s = String(v ?? '');
      return (s.includes(',') || s.includes('"') || s.includes('\n')) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const content = '\uFEFF' + [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`File ${filename} berhasil diunduh.`);
  }

  function getInitials(name) {
    const parts = String(name || 'AD').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(parts[0] || 'AD').slice(0, 2).toUpperCase();
  }

  function applyServerBootstrap(boot) {
    DATA = boot.data;
    state.user = boot.user;
    state.dbMode = boot.dbMode || 'sqlite';
    state.kodeLabels = boot.kodeLabels || {};
    state.uploadLogs = boot.uploadLogs || [];
    state.auditLogs = boot.auditLogs || [];
    state.users = boot.users || [];
    if (state.user) {
      const av = document.getElementById('profileAvatar');
      if (av) av.textContent = getInitials(state.user.displayName);
      document.getElementById('userDisplayName').textContent = state.user.displayName;
      document.getElementById('userRoleLabel').textContent = `${state.user.username} (${state.user.role})`;
      const lb = document.getElementById('logoutBtn');
      if (lb) lb.style.display = 'inline-flex';
    }
    const dbLbl = document.getElementById('dbModeLabel');
    if (dbLbl) dbLbl.textContent = state.dbMode.toUpperCase();
    populateGlobalFilters();
  }

  function showLoginScreen(show) {
    const el = document.getElementById('loginScreen');
    if (el) el.style.display = show ? 'flex' : 'none';
  }

  async function bootServerSession() {
    try {
      const meResp = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!meResp.ok) return false;
      const me = await meResp.json();
      if (!me.serverMode) return false;
      state.serverMode = true;
      if (!me.authenticated) {
        showLoginScreen(true);
        return true;
      }
      const bootResp = await fetch('/api/bootstrap', { cache: 'no-store' });
      if (!bootResp.ok) {
        showLoginScreen(true);
        return true;
      }
      const boot = await bootResp.json();
      applyServerBootstrap(boot);
      showLoginScreen(false);
      const initialHash = window.location.hash.replace(/^#/, '');
      if (TITLES[initialHash]) setRoute(initialHash, true);
      else render();
      return true;
    } catch (_) {
      return false;
    }
  }

  window.DASIS_RELOAD_BOOTSTRAP = async function () {
    const resp = await fetch('/api/bootstrap?refresh=1', { cache: 'no-store' });
    if (!resp.ok) throw new Error('Gagal memuat ulang data.');
    const boot = await resp.json();
    applyServerBootstrap(boot);
    render();
    showToast('Data berhasil disegarkan dari Google Sheets.');
  };

  // ==================== WIRE GLOBAL SHELL ====================
  async function init() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => setRoute(btn.dataset.route));
    });

    document.querySelectorAll('#semesterSwitch button').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        state.semester = btn.dataset.sem;
        document.querySelectorAll('#semesterSwitch button').forEach(b => b.classList.toggle('active', b === btn));
        render();
      });
    });

    document.getElementById('globalWilayahFilter').addEventListener('change', (e) => {
      state.wilayahFilter = e.target.value;
      render();
    });

    document.getElementById('openSidebarBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebarBackdrop').classList.add('open');
    });
    const closeSidebar = () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.remove('open');
    };
    document.getElementById('closeSidebarBtn').addEventListener('click', closeSidebar);
    document.getElementById('sidebarBackdrop').addEventListener('click', closeSidebar);

    const closeDrawer = () => document.getElementById('drawerOverlay').classList.remove('open');
    document.getElementById('closeDrawerBtn').addEventListener('click', closeDrawer);
    document.getElementById('drawerOverlay').addEventListener('click', (e) => {
      if (e.target.id === 'drawerOverlay') closeDrawer();
    });
    // Sidebar compact toggle + persistence
    const shell = document.getElementById('appShell');
    const collapseBtn = document.getElementById('collapseSidebarBtn');
    try {
      if (localStorage.getItem('dasis_sidebar_compact') === '1') shell.classList.add('sidebar-compact');
    } catch (_) {}
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        shell.classList.toggle('sidebar-compact');
        try { localStorage.setItem('dasis_sidebar_compact', shell.classList.contains('sidebar-compact') ? '1' : '0'); } catch (_) {}
      });
    }

    // Sidebar quick menu search + keyboard shortcut (/ or Ctrl+K)
    const menuSearch = document.getElementById('sidebarMenuSearch');
    const navEmpty = document.getElementById('navSearchEmpty');
    const filterSidebarMenu = (rawQ) => {
      const q = String(rawQ || '').trim().toLowerCase();
      let totalVisible = 0;
      document.querySelectorAll('#sidebarNav .nav-group').forEach(grp => {
        let visInGrp = 0;
        grp.querySelectorAll('.nav-item').forEach(btn => {
          const hay = (btn.textContent + ' ' + (btn.dataset.keywords || '')).toLowerCase();
          const show = !q || hay.includes(q);
          btn.style.display = show ? '' : 'none';
          if (show) { visInGrp++; totalVisible++; }
        });
        grp.style.display = visInGrp > 0 ? '' : 'none';
      });
      if (navEmpty) navEmpty.style.display = totalVisible === 0 ? 'block' : 'none';
    };

    if (menuSearch) {
      menuSearch.addEventListener('input', (e) => filterSidebarMenu(e.target.value));
      menuSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const first = document.querySelector('#sidebarNav .nav-item:not([style*="display: none"])');
          if (first) {
            setRoute(first.dataset.route);
            menuSearch.value = '';
            filterSidebarMenu('');
            menuSearch.blur();
          }
        } else if (e.key === 'Escape') {
          menuSearch.value = '';
          filterSidebarMenu('');
          menuSearch.blur();
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeDrawer(); closeSidebar(); }
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !inInput)) {
        if (menuSearch) {
          e.preventDefault();
          shell.classList.remove('sidebar-compact');
          menuSearch.focus();
          menuSearch.select();
        }
      }
    });

    document.getElementById('printReportBtn').addEventListener('click', () => window.print());

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        DATA = null;
        state.user = null;
        state.wilayahFilter = 'ALL';
        const lb = document.getElementById('logoutBtn');
        if (lb) lb.style.display = 'none';
        document.getElementById('main-content').innerHTML = '';
        showLoginScreen(true);
      });
    }

    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = document.getElementById('loginError');
        const btn = document.getElementById('loginSubmitBtn');
        errBox.style.display = 'none';
        btn.disabled = true;
        btn.textContent = 'Memproses...';
        try {
          const resp = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: document.getElementById('loginUser').value.trim(),
              password: document.getElementById('loginPass').value,
            }),
          });
          const json = await resp.json();
          if (!resp.ok) throw new Error(json.error || 'Login gagal.');
          document.getElementById('loginPass').value = '';
          await bootServerSession();
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        } finally {
          btn.disabled = false;
          btn.textContent = 'Masuk';
        }
      });
    }

    window.addEventListener('hashchange', () => {
      if (!DATA) return;
      const r = window.location.hash.replace(/^#/, '');
      if (TITLES[r] && r !== state.route) setRoute(r, true);
    });

    const isServer = window.location.protocol.startsWith('http') && await bootServerSession();
    if (!isServer && DATA) {
      populateGlobalFilters();
      const initialHash = window.location.hash.replace(/^#/, '');
      if (TITLES[initialHash]) setRoute(initialHash, true);
      else render();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
