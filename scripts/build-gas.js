const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DASH_DIR = path.join(ROOT, 'dashboard');
const GAS_DIR = path.join(ROOT, 'google-apps-script');
if (!fs.existsSync(GAS_DIR)) fs.mkdirSync(GAS_DIR, { recursive: true });

const css = fs.readFileSync(path.join(DASH_DIR, 'styles.css'), 'utf8');
const charts = fs.readFileSync(path.join(DASH_DIR, 'charts.js'), 'utf8');
const appJs = fs.readFileSync(path.join(DASH_DIR, 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(DASH_DIR, 'index.html'), 'utf8');

// 1. Styles.html
fs.writeFileSync(path.join(GAS_DIR, 'Styles.html'), `<style>\n${css}\n</style>\n`, 'utf8');

// 2. Charts.html
fs.writeFileSync(path.join(GAS_DIR, 'Charts.html'), `<script>\n${charts}\n</script>\n`, 'utf8');

// 3. Index.html (GAS HtmlService template)
let gasIndex = indexHtml
  .replace('<link rel="stylesheet" href="styles.css">', "<?!= include('Styles'); ?>")
  .replace(
    '<button type="button" class="btn btn-sm" id="printReportBtn" title="Cetak halaman aktif">',
    `<button type="button" class="btn btn-sm" id="gasRefreshBtn" title="Muat ulang data dari Google Sheets">Segarkan Sheet</button>\n          <button type="button" class="btn btn-sm" id="printReportBtn" title="Cetak halaman aktif">`
  )
  .replace(
    '  <script src="data.js"></script>\n  <script src="charts.js"></script>\n  <script src="app.js"></script>',
    `  <div class="login-screen" id="gasLoadingScreen" style="display:flex">\n    <div class="login-card" style="text-align:center">\n      <div class="wordmark" style="justify-content:center;margin-bottom:8px"><span>DASIS</span><span class="wordmark-tag">Google Sheets</span></div>\n      <h2 style="margin:0 0 6px;font-size:16px">Memuat Data dari Google Sheets...</h2>\n      <p id="gasLoadingMsg" style="margin:0;font-size:13px;color:var(--ink-secondary)">Membaca 6 sheet dan menormalisasi angka.</p>\n      <div id="gasErrorBox" class="notice notice-danger" style="display:none;margin-top:12px;text-align:left"></div>\n    </div>\n  </div>\n  <?!= include('Charts'); ?>\n  <?!= include('App'); ?>`
  );

fs.writeFileSync(path.join(GAS_DIR, 'Index.html'), gasIndex, 'utf8');

// 4. App.html: add GAS runtime bridge before app.js and hook bootServerSession + saveKodeLabels
const gasBridge = `
(function () {
  window.DASIS_GAS_MODE = typeof google !== 'undefined' && google.script && google.script.run;
  if (!window.DASIS_GAS_MODE) return;

  const TOKEN_KEY = 'dasis_gas_sid';
  const getToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } };
  const setToken = (t) => { try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch (_) {} };
  const hideLoading = () => { const ls = document.getElementById('gasLoadingScreen'); if (ls) ls.style.display = 'none'; };
  const showLoading = (msg) => {
    const ls = document.getElementById('gasLoadingScreen');
    const lm = document.getElementById('gasLoadingMsg');
    if (lm && msg) lm.textContent = msg;
    if (ls) ls.style.display = 'flex';
  };

  // Intercept /api/* calls and route them cleanly to google.script.run
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (url, opts) {
    const u = String(url || '');
    const method = (opts && opts.method ? opts.method : 'GET').toUpperCase();
    const parseBody = () => { try { return JSON.parse((opts && opts.body) || '{}'); } catch (_) { return {}; } };

    if (u === '/api/auth/me') {
      return new Promise((resolve) => {
        google.script.run
          .withSuccessHandler((res) => {
            if (!res.authenticated) hideLoading();
            resolve({ ok: true, json: () => Promise.resolve(res) });
          })
          .withFailureHandler(() => {
            hideLoading();
            resolve({ ok: true, json: () => Promise.resolve({ authenticated: false, serverMode: true }) });
          })
          .authMe(getToken());
      });
    }
    if (u === '/api/auth/login' && method === 'POST') {
      const b = parseBody();
      return new Promise((resolve) => {
        google.script.run
          .withSuccessHandler((res) => {
            setToken(res.token || '');
            showLoading('Login berhasil. Membaca 6 sheet Google Sheets...');
            resolve({ ok: true, json: () => Promise.resolve(res) });
          })
          .withFailureHandler((err) => {
            resolve({ ok: false, json: () => Promise.resolve({ error: (err && err.message) ? err.message : 'Login gagal.' }) });
          })
          .authLogin(b.username, b.password);
      });
    }
    if (u === '/api/auth/logout' && method === 'POST') {
      const tok = getToken();
      setToken('');
      return new Promise((resolve) => {
        google.script.run
          .withSuccessHandler(() => resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }))
          .withFailureHandler(() => resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }))
          .authLogout(tok);
      });
    }
    if (u === '/api/bootstrap' || u.startsWith('/api/bootstrap?')) {
      const isForce = u.includes('refresh=1');
      return new Promise((resolve, reject) => {
        google.script.run
          .withSuccessHandler((boot) => {
            hideLoading();
            resolve({ ok: true, json: () => Promise.resolve(boot) });
          })
          .withFailureHandler((err) => {
            const box = document.getElementById('gasErrorBox');
            if (box) {
              box.textContent = (err && err.message) ? err.message : String(err);
              box.style.display = 'block';
            }
            reject(err);
          })
          .getDashboardBootstrap(isForce, getToken());
      });
    }
    if (u === '/api/kode-labels' && method === 'POST') {
      const b = parseBody();
      return new Promise((resolve) => {
        google.script.run
          .withSuccessHandler((res) => resolve({ ok: true, json: () => Promise.resolve(res) }))
          .withFailureHandler((err) => resolve({ ok: false, json: () => Promise.resolve({ error: err.message }) }))
          .saveKodeLabels(b.labels || {}, getToken());
      });
    }
    if (u === '/api/users' && method === 'POST') {
      const b = parseBody();
      return new Promise((resolve) => {
        google.script.run
          .withSuccessHandler((res) => resolve({ ok: true, json: () => Promise.resolve(res) }))
          .withFailureHandler((err) => resolve({ ok: false, json: () => Promise.resolve({ error: err.message }) }))
          .saveUserAccount(b, getToken());
      });
    }
    if (u === '/api/users' && method === 'DELETE') {
      const b = parseBody();
      return new Promise((resolve) => {
        google.script.run
          .withSuccessHandler((res) => resolve({ ok: true, json: () => Promise.resolve(res) }))
          .withFailureHandler((err) => resolve({ ok: false, json: () => Promise.resolve({ error: err.message }) }))
          .deleteUserAccount(b.username, getToken());
      });
    }
    return origFetch ? origFetch(url, opts) : Promise.reject(new Error('Fetch tidak tersedia.'));
  };

  document.addEventListener('DOMContentLoaded', () => {
    const rb = document.getElementById('gasRefreshBtn');
    if (rb) {
      rb.addEventListener('click', async () => {
        rb.disabled = true;
        const prevText = rb.textContent;
        rb.textContent = 'Menyegarkan...';
        try {
          if (typeof window.DASIS_RELOAD_BOOTSTRAP === 'function') {
            await window.DASIS_RELOAD_BOOTSTRAP();
          }
        } catch (err) {
          alert('Gagal menyegarkan data: ' + ((err && err.message) ? err.message : String(err)));
        } finally {
          rb.disabled = false;
          rb.textContent = prevText;
        }
      });
    }
  });
})();
`;

fs.writeFileSync(path.join(GAS_DIR, 'App.html'), `<script>\n${gasBridge}\n${appJs}\n</script>\n`, 'utf8');

console.log('Generated Google Apps Script files in:', GAS_DIR);
['Code.gs', 'Index.html', 'Styles.html', 'Charts.html', 'App.html'].forEach(f => {
  const p = path.join(GAS_DIR, f);
  if (fs.existsSync(p)) console.log(' -', f, (fs.statSync(p).size / 1024).toFixed(1), 'KB');
});
