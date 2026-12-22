(function () {
  const fmtInt = (n) => Math.round(n || 0).toLocaleString('id-ID');
  const fmtPct = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n)) ? 'N/A' : Number(n).toFixed(d).replace('.', ',') + '%';

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function showTip(evt, html) {
    const tip = document.getElementById('chartTooltip');
    if (!tip) return;
    tip.innerHTML = html;
    tip.classList.add('visible');
    const pad = 12;
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    const rect = tip.getBoundingClientRect();
    if (x + rect.width > window.innerWidth - 10) x = evt.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = evt.clientY - rect.height - pad;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  }

  function hideTip() {
    const tip = document.getElementById('chartTooltip');
    if (tip) tip.classList.remove('visible');
  }

  function shortDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][parseInt(m, 10) - 1] || m;
    return `${parseInt(d, 10)} ${mon}`;
  }

  function niceMax(val) {
    if (val <= 0) return 10;
    const pow = Math.pow(10, Math.floor(Math.log10(val)));
    const f = val / pow;
    if (f <= 1) return 1 * pow;
    if (f <= 2) return 2 * pow;
    if (f <= 5) return 5 * pow;
    return 10 * pow;
  }

  // 1. Horizontal ranked bar chart (e.g., % Pencapaian Target per Wilayah)
  function renderRankedBars(container, items, opts = {}) {
    if (!items || !items.length) {
      container.innerHTML = '<div class="empty-state"><p>Tidak ada data untuk ditampilkan.</p></div>';
      return;
    }
    const maxVal = opts.autoScale ? niceMax(Math.max(1, ...items.map(it => it.value || 0))) : Math.max(100, ...items.map(it => it.value || 0));
    const width = 680;
    const rowH = 30;
    const labelW = 205;
    const rightW = 78;
    const barMaxW = width - labelW - rightW - 12;
    const topPad = 14;
    const height = topPad + items.length * rowH + 22;
    const refVal = opts.refValue ?? (opts.autoScale ? 0 : 85);
    const refX = labelW + (refVal / maxVal) * barMaxW;

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(opts.ariaLabel || 'Grafik peringkat wilayah')}">`;
    // Grid lines
    const ticks = opts.autoScale ? [0, maxVal * 0.25, maxVal * 0.5, maxVal * 0.75, maxVal] : [0, 25, 50, 75, 100];
    ticks.forEach(tick => {
      const tx = labelW + (tick / maxVal) * barMaxW;
      svg += `<line x1="${tx}" y1="${topPad - 4}" x2="${tx}" y2="${height - 18}" stroke="#E6ECEF" stroke-width="1"/>`;
      svg += `<text x="${tx}" y="${height - 4}" text-anchor="middle" fill="#5E6D7A" font-size="10.5">${opts.autoScale ? fmtInt(tick) : tick + '%'}</text>`;
    });

    items.forEach((it, idx) => {
      const y = topPad + idx * rowH;
      const val = Math.max(0, it.value || 0);
      const bw = Math.max(2, (val / maxVal) * barMaxW);
      const color = opts.fixedColor || (val >= 85 ? '#157347' : (val >= 70 ? '#0E6B5E' : '#B42318'));
      const shortName = it.label.length > 27 ? it.label.slice(0, 26) + '...' : it.label;
      const rightText = opts.autoScale ? `${fmtInt(val)}${opts.valueSuffix || ''}` : fmtPct(it.value, 1);
      svg += `<g class="rb-row" data-idx="${idx}" style="cursor:${opts.onClick ? 'pointer' : 'default'}">`;
      svg += `<rect x="0" y="${y}" width="${width}" height="${rowH - 2}" fill="transparent"/>`;
      svg += `<text x="${labelW - 10}" y="${y + 18}" text-anchor="end" fill="${it.highlight ? '#0B544A' : '#141B1F'}" font-size="12" font-weight="${it.highlight ? '700' : '500'}">${esc(shortName)}</text>`;
      svg += `<rect x="${labelW}" y="${y + 6}" width="${barMaxW}" height="15" rx="3" fill="#EEF2F4"/>`;
      svg += `<rect x="${labelW}" y="${y + 6}" width="${bw}" height="15" rx="3" fill="${color}"/>`;
      svg += `<text x="${labelW + barMaxW + 8}" y="${y + 18}" text-anchor="start" fill="#141B1F" font-size="12" font-weight="600" style="font-variant-numeric:tabular-nums">${esc(rightText)}</text>`;
      svg += `</g>`;
    });

    // Reference marker
    if (refVal > 0 && refVal <= maxVal) {
      svg += `<line x1="${refX}" y1="${topPad - 6}" x2="${refX}" y2="${height - 18}" stroke="#141B1F" stroke-width="1" stroke-dasharray="3,3"/>`;
    }
    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll('.rb-row').forEach(el => {
      const idx = parseInt(el.dataset.idx, 10);
      const it = items[idx];
      el.addEventListener('mousemove', (e) => {
        showTip(e, `<strong>${esc(it.label)}</strong><br>${esc(it.tooltip || fmtPct(it.value, 1))}`);
      });
      el.addEventListener('mouseleave', hideTip);
      if (opts.onClick) el.addEventListener('click', () => opts.onClick(it));
    });
  }

  // 2. Grouped vertical bar chart (e.g., Kode V-Q: TA 26/27 vs TA 25/26)
  function renderGroupedBars(container, groups, opts = {}) {
    if (!groups || !groups.length) {
      container.innerHTML = '<div class="empty-state"><p>Semua kode bernilai 0 pada filter ini.</p></div>';
      return;
    }
    const width = 660;
    const height = 250;
    const pad = { top: 18, right: 16, bottom: 40, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxV = niceMax(Math.max(...groups.map(g => Math.max(g.a || 0, g.b || 0))));

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(opts.ariaLabel || 'Grafik perbandingan per kode')}">`;
    for (let i = 0; i <= 4; i++) {
      const v = (maxV / 4) * i;
      const y = pad.top + plotH - (v / maxV) * plotH;
      svg += `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#E6ECEF" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#5E6D7A" font-size="11">${fmtInt(v)}</text>`;
    }

    const slotW = plotW / groups.length;
    const barW = Math.min(20, Math.max(6, (slotW - 10) / 2));

    groups.forEach((g, idx) => {
      const cx = pad.left + idx * slotW + slotW / 2;
      const hA = ((g.a || 0) / maxV) * plotH;
      const hB = ((g.b || 0) / maxV) * plotH;
      const yA = pad.top + plotH - hA;
      const yB = pad.top + plotH - hB;
      svg += `<g class="gb-col" data-idx="${idx}" style="cursor:default">`;
      svg += `<rect x="${pad.left + idx * slotW}" y="${pad.top}" width="${slotW}" height="${plotH + 22}" fill="transparent"/>`;
      svg += `<rect x="${cx - barW - 1}" y="${yB}" width="${barW}" height="${Math.max(0, hB)}" rx="2" fill="#9FB0BE"/>`;
      svg += `<rect x="${cx + 1}" y="${yA}" width="${barW}" height="${Math.max(0, hA)}" rx="2" fill="#0E6B5E"/>`;
      svg += `<text x="${cx}" y="${height - 18}" text-anchor="middle" fill="#141B1F" font-size="11.5" font-weight="600">${esc(g.label)}</text>`;
      if (g.subLabel) {
        svg += `<text x="${cx}" y="${height - 5}" text-anchor="middle" fill="#5E6D7A" font-size="9.5">${esc(g.subLabel)}</text>`;
      }
      svg += `</g>`;
    });

    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll('.gb-col').forEach(el => {
      const g = groups[parseInt(el.dataset.idx, 10)];
      el.addEventListener('mousemove', (e) => {
        const diff = g.a - g.b;
        const pct = g.b > 0 ? ((diff / g.b) * 100) : (g.a > 0 ? 100 : 0);
        showTip(e, `<strong>${esc(g.title || g.label)}</strong><br>TA 26/27: ${fmtInt(g.a)}<br>TA 25/26: ${fmtInt(g.b)}<br>Selisih: ${diff >= 0 ? '+' : ''}${fmtInt(diff)} (${fmtPct(pct, 1)})`);
      });
      el.addEventListener('mouseleave', hideTip);
    });
  }

  // 3. Multi-series Time Series (Cumulative Line or Daily Bars)
  function renderTimeSeries(container, dates, seriesList, opts = {}) {
    if (!dates || !dates.length || !seriesList.length) {
      container.innerHTML = '<div class="empty-state"><p>Tidak ada data harian untuk rentang tanggal ini.</p></div>';
      return;
    }
    const mode = opts.mode || 'cumulative'; // 'cumulative' | 'daily'
    const width = 920;
    const height = 310;
    const pad = { top: 22, right: 20, bottom: 38, left: 60 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const prepared = seriesList.map(s => {
      let arr = s.values;
      if (mode === 'cumulative') {
        let acc = 0;
        arr = s.values.map(v => (acc += v));
      }
      return { ...s, arr };
    });

    const maxV = niceMax(Math.max(1, ...prepared.flatMap(s => s.arr)));
    const xOf = (i) => dates.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (dates.length - 1)) * plotW;
    const yOf = (v) => pad.top + plotH - (v / maxV) * plotH;

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik tren pendaftaran harian">`;
    // Y grid
    for (let i = 0; i <= 4; i++) {
      const v = (maxV / 4) * i;
      const y = yOf(v);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#E6ECEF" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#5E6D7A" font-size="11">${fmtInt(v)}</text>`;
    }

    // X ticks (up to 7 evenly spaced)
    const tickCount = Math.min(7, dates.length);
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.round((i / Math.max(1, tickCount - 1)) * (dates.length - 1));
      const x = xOf(idx);
      svg += `<text x="${x}" y="${height - 12}" text-anchor="middle" fill="#5E6D7A" font-size="11">${shortDate(dates[idx])}</text>`;
    }

    if (mode === 'daily' && prepared.length === 1) {
      const s = prepared[0];
      const bw = Math.max(1.5, (plotW / dates.length) * 0.78);
      s.arr.forEach((v, i) => {
        const x = xOf(i) - bw / 2;
        const y = yOf(v);
        svg += `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(0, pad.top + plotH - y)}" fill="${s.color}" opacity="0.88"/>`;
      });
    } else {
      prepared.forEach(s => {
        const pts = s.arr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
        if (prepared.length === 1 && mode === 'cumulative') {
          const areaPts = `${pad.left},${pad.top + plotH} ${pts} ${xOf(dates.length - 1).toFixed(1)},${pad.top + plotH}`;
          svg += `<polygon points="${areaPts}" fill="${s.color}" opacity="0.09"/>`;
        }
        svg += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
      });
    }

    // Peak annotation for single daily series
    if (mode === 'daily' && prepared.length === 1) {
      let peakI = 0;
      prepared[0].arr.forEach((v, i) => { if (v > prepared[0].arr[peakI]) peakI = i; });
      if (prepared[0].arr[peakI] > 0) {
        const px = xOf(peakI);
        const py = yOf(prepared[0].arr[peakI]);
        svg += `<circle cx="${px}" cy="${py}" r="4" fill="#B42318"/>`;
        const anchor = px > width * 0.75 ? 'end' : 'start';
        const dx = anchor === 'end' ? -8 : 8;
        svg += `<text x="${px + dx}" y="${Math.max(14, py - 6)}" text-anchor="${anchor}" fill="#B42318" font-size="11" font-weight="700">Puncak: ${fmtInt(prepared[0].arr[peakI])} (${shortDate(dates[peakI])})</text>`;
      }
    }

    // Crosshair hover layer
    svg += `<line class="ts-cross" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="#485662" stroke-width="1" stroke-dasharray="3,3" opacity="0"/>`;
    svg += `<rect class="ts-hit" x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>`;
    svg += `</svg>`;
    container.innerHTML = svg;

    const svgEl = container.querySelector('svg');
    const hit = container.querySelector('.ts-hit');
    const cross = container.querySelector('.ts-cross');

    hit.addEventListener('mousemove', (e) => {
      const rect = svgEl.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * width;
      const t = Math.max(0, Math.min(1, (relX - pad.left) / plotW));
      const idx = Math.round(t * (dates.length - 1));
      const cx = xOf(idx);
      cross.setAttribute('x1', cx);
      cross.setAttribute('x2', cx);
      cross.setAttribute('opacity', '0.8');

      const lines = prepared.map(s => {
        const val = s.arr[idx];
        return `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${s.color};margin-right:6px;"></span>${esc(s.label)}: <strong>${fmtInt(val)}</strong>`;
      }).join('<br>');
      showTip(e, `<strong>${dates[idx]}</strong> (${mode === 'cumulative' ? 'Kumulatif' : 'Harian'})<br>${lines}`);
    });
    hit.addEventListener('mouseleave', () => {
      cross.setAttribute('opacity', '0');
      hideTip();
    });
  }

  // 4. Clean stacked bar summary (composition)
  function renderStackedBar(container, segments) {
    const total = segments.reduce((a, s) => a + (s.value || 0), 0);
    if (!total) {
      container.innerHTML = '<div class="panel-subtitle">Belum ada data.</div>';
      return;
    }
    const bar = segments.map(s => {
      const pct = (s.value / total) * 100;
      return `<div class="stacked-seg" data-label="${esc(s.label)}" data-val="${s.value}" data-pct="${pct.toFixed(1)}" style="width:${pct.toFixed(3)}%;background:${s.color};"></div>`;
    }).join('');
    const legend = segments.map(s => {
      const pct = (s.value / total) * 100;
      return `<div class="legend-item"><span class="legend-swatch" style="background:${s.color}"></span><span>${esc(s.label)}: <strong class="tabular">${fmtInt(s.value)}</strong> (${fmtPct(pct, 1)})</span></div>`;
    }).join('');
    container.innerHTML = `<div class="stacked-bar-track">${bar}</div><div class="chart-legend">${legend}</div>`;
    container.querySelectorAll('.stacked-seg').forEach(el => {
      el.addEventListener('mousemove', (e) => {
        showTip(e, `<strong>${esc(el.dataset.label)}</strong><br>${fmtInt(el.dataset.val)} siswa (${String(el.dataset.pct).replace('.', ',')}%)`);
      });
      el.addEventListener('mouseleave', hideTip);
    });
  }

  // 5. Colored vertical bars (e.g., Cohort year distribution)
  function renderColoredBars(container, items, opts = {}) {
    if (!items || !items.length) {
      container.innerHTML = '<div class="empty-state"><p>Tidak ada data untuk ditampilkan.</p></div>';
      return;
    }
    const width = 620;
    const height = 240;
    const pad = { top: 22, right: 16, bottom: 38, left: 52 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxV = niceMax(Math.max(1, ...items.map(it => it.value || 0)));

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(opts.ariaLabel || 'Grafik distribusi angkatan')}">`;
    for (let i = 0; i <= 4; i++) {
      const v = (maxV / 4) * i;
      const y = pad.top + plotH - (v / maxV) * plotH;
      svg += `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#E6ECEF" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#5E6D7A" font-size="11">${fmtInt(v)}</text>`;
    }

    const slotW = plotW / items.length;
    const barW = Math.min(36, Math.max(14, slotW * 0.56));

    items.forEach((it, idx) => {
      const cx = pad.left + idx * slotW + slotW / 2;
      const h = ((it.value || 0) / maxV) * plotH;
      const y = pad.top + plotH - h;
      svg += `<g class="cb-col" data-idx="${idx}" style="cursor:${opts.onClick ? 'pointer' : 'default'}">`;
      svg += `<rect x="${pad.left + idx * slotW}" y="${pad.top}" width="${slotW}" height="${plotH + 22}" fill="transparent"/>`;
      svg += `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${Math.max(2, h)}" rx="3" fill="${it.color || '#0E6B5E'}"/>`;
      svg += `<text x="${cx}" y="${Math.max(14, y - 5)}" text-anchor="middle" fill="#141B1F" font-size="11" font-weight="600" style="font-variant-numeric:tabular-nums">${fmtInt(it.value)}</text>`;
      svg += `<text x="${cx}" y="${height - 14}" text-anchor="middle" fill="#141B1F" font-size="11.5" font-weight="600">${esc(it.label)}</text>`;
      svg += `</g>`;
    });

    svg += `</svg>`;
    container.innerHTML = svg;

    container.querySelectorAll('.cb-col').forEach(el => {
      const it = items[parseInt(el.dataset.idx, 10)];
      el.addEventListener('mousemove', (e) => {
        showTip(e, `<strong>${esc(it.title || it.label)}</strong><br>${esc(it.tooltip || fmtInt(it.value) + ' siswa')}`);
      });
      el.addEventListener('mouseleave', hideTip);
      if (opts.onClick) el.addEventListener('click', () => opts.onClick(it));
    });
  }

  function addDaysISO(iso, k) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + k)).toISOString().slice(0, 10);
  }

  // 6. Forecast chart: actual cumulative + linear projection + required path + target line
  function renderForecast(container, o) {
    const n = o.actual.length;
    if (!n) {
      container.innerHTML = '<div class="empty-state"><p>Tidak ada data harian untuk proyeksi.</p></div>';
      return;
    }
    const days = Math.max(1, o.daysRemaining);
    const H = n - 1 + days;
    const width = 920;
    const height = 320;
    const pad = { top: 26, right: 28, bottom: 38, left: 64 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const projEnd = o.base + o.rate * days;
    const maxV = niceMax(Math.max(1, o.target || 0, projEnd, o.base, ...o.actual) * 1.05);
    const xOf = (i) => pad.left + (i / H) * plotW;
    const yOf = (v) => pad.top + plotH - (v / maxV) * plotH;
    const xNow = xOf(n - 1);
    const yBase = yOf(o.base);

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik realisasi dan proyeksi target">`;
    for (let i = 0; i <= 4; i++) {
      const v = (maxV / 4) * i;
      const y = yOf(v);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#E6ECEF" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#5E6D7A" font-size="11">${fmtInt(v)}</text>`;
    }
    for (let i = 0; i < 7; i++) {
      const idx = Math.round((i / 6) * H);
      svg += `<text x="${xOf(idx)}" y="${height - 12}" text-anchor="middle" fill="#5E6D7A" font-size="11">${shortDate(addDaysISO(o.firstDate, idx))}</text>`;
    }

    // Future zone shading
    svg += `<rect x="${xNow}" y="${pad.top}" width="${width - pad.right - xNow}" height="${plotH}" fill="#F4F6F7"/>`;
    svg += `<line x1="${xNow}" y1="${pad.top}" x2="${xNow}" y2="${pad.top + plotH}" stroke="#7E8E9C" stroke-width="1" stroke-dasharray="3,3"/>`;
    svg += `<text x="${xNow + 6}" y="${pad.top + 12}" fill="#485662" font-size="11" font-weight="600">Hari ini</text>`;

    // Actual
    const pts = o.actual.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    svg += `<polygon points="${pad.left},${pad.top + plotH} ${pts} ${xNow.toFixed(1)},${pad.top + plotH}" fill="#0E6B5E" opacity="0.09"/>`;
    svg += `<polyline points="${pts}" fill="none" stroke="#0E6B5E" stroke-width="2.2" stroke-linejoin="round"/>`;

    // Target
    if (o.target) {
      const yT = yOf(o.target);
      svg += `<line x1="${pad.left}" y1="${yT}" x2="${width - pad.right}" y2="${yT}" stroke="#B42318" stroke-width="1.2" stroke-dasharray="5,4"/>`;
      svg += `<text x="${pad.left + 6}" y="${yT - 6}" fill="#B42318" font-size="11" font-weight="700">Target ${fmtInt(o.target)}</text>`;
      if (o.target > o.base) {
        svg += `<line x1="${xNow}" y1="${yBase}" x2="${xOf(H)}" y2="${yT}" stroke="#B86B11" stroke-width="1.8" stroke-dasharray="2,4"/>`;
      }
    }

    // Projection
    const yP = yOf(projEnd);
    svg += `<line x1="${xNow}" y1="${yBase}" x2="${xOf(H)}" y2="${yP}" stroke="#2E6F9E" stroke-width="2.2" stroke-dasharray="7,4"/>`;
    svg += `<circle cx="${xOf(H)}" cy="${yP}" r="4" fill="#2E6F9E"/>`;
    svg += `<text x="${xOf(H) - 8}" y="${yP + (o.target && Math.abs(yP - yOf(o.target)) < 16 ? 16 : -8)}" text-anchor="end" fill="#2E6F9E" font-size="11" font-weight="700">Proyeksi ${fmtInt(projEnd)}</text>`;

    svg += `<line class="fc-cross" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="#485662" stroke-width="1" stroke-dasharray="3,3" opacity="0"/>`;
    svg += `<rect class="fc-hit" x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>`;
    svg += `</svg>`;
    container.innerHTML = svg;

    const svgEl = container.querySelector('svg');
    const cross = container.querySelector('.fc-cross');
    container.querySelector('.fc-hit').addEventListener('mousemove', (e) => {
      const rect = svgEl.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * width;
      const idx = Math.round(Math.max(0, Math.min(1, (relX - pad.left) / plotW)) * H);
      cross.setAttribute('x1', xOf(idx));
      cross.setAttribute('x2', xOf(idx));
      cross.setAttribute('opacity', '0.8');
      const date = addDaysISO(o.firstDate, idx);
      let html = `<strong>${date}</strong><br>`;
      if (idx <= n - 1) {
        html += `Aktual kumulatif: <strong>${fmtInt(o.actual[idx])}</strong>`;
      } else {
        const k = idx - (n - 1);
        html += `Proyeksi laju saat ini: <strong>${fmtInt(o.base + o.rate * k)}</strong>`;
        if (o.target && o.target > o.base) html += `<br>Jalur yang dibutuhkan: <strong>${fmtInt(o.base + ((o.target - o.base) * k) / days)}</strong>`;
      }
      showTip(e, html);
    });
    container.querySelector('.fc-hit').addEventListener('mouseleave', () => {
      cross.setAttribute('opacity', '0');
      hideTip();
    });
  }

  window.DASIS_CHARTS = {
    renderRankedBars,
    renderGroupedBars,
    renderTimeSeries,
    renderStackedBar,
    renderColoredBars,
    renderForecast,
    addDaysISO,
    fmtInt,
    fmtPct,
    shortDate,
  };
})();
