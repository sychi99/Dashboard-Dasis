const http = require('http');
const fs = require('fs');
const path = require('path');

// Minimal .env loader (no external dependency)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach(line => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const eq = t.indexOf('=');
    if (eq < 0) return;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  });
}

const db = require('./src/db');
const auth = require('./src/auth');
const etl = require('./src/csv-etl');

const DASHBOARD_DIR = path.join(__dirname, 'dashboard');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = parseInt(process.env.SERVER_PORT || process.env.PORT || '4173', 10);
const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB for large CSV uploads
const STARTED_AT = Date.now();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

db.initDb();
auth.seedDefaultUsers();
etl.seedDatasetsFromRoot(db, __dirname);

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}

function sendJSON(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    ...extraHeaders,
  });
  res.end(body);
}

function readJSONBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Ukuran payload melebihi batas 25 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (_) {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function buildBootstrapPayload(user) {
  const { data: rawData, meta: datasetMeta } = db.getAllDatasets();
  const dataQuality = etl.buildDataQuality(rawData);

  // Server-side RBAC scoping for kepala_wilayah
  const scopedData = {
    generatedAt: new Date().toISOString(),
    codes: etl.CODES,
    allSmt: rawData.allSmt,
    smt1: rawData.smt1,
    smt2: rawData.smt2,
    capaianTarget: rawData.capaianTarget,
    perhari: rawData.perhari,
    cekDasis: rawData.cekDasis,
    sebarBrosur: rawData.sebarBrosur || null,
    dataQuality,
  };

  if (user.role === 'kepala_wilayah' && user.wilayahKode) {
    const wk = user.wilayahKode;
    const filterWil = (obj) => {
      if (!obj || !Array.isArray(obj.wilayah)) return obj;
      const matched = obj.wilayah.filter(w => w.kode === wk);
      return { ...obj, wilayah: matched, total: matched[0] || obj.total };
    };
    scopedData.allSmt = filterWil(scopedData.allSmt);
    scopedData.smt1 = filterWil(scopedData.smt1);
    scopedData.smt2 = filterWil(scopedData.smt2);
    scopedData.capaianTarget = filterWil(scopedData.capaianTarget);
    if (scopedData.perhari) {
      const mw = scopedData.perhari.wilayah.filter(w => w.kode === wk);
      scopedData.perhari = { ...scopedData.perhari, wilayah: mw, total: mw[0] || scopedData.perhari.total };
    }
    if (wk !== '961' && scopedData.cekDasis) {
      scopedData.cekDasis = { ...scopedData.cekDasis, rows: [] };
    }
  }

  return {
    user: {
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      wilayahKode: user.wilayahKode,
      canUpload: auth.canUpload(user),
      canEditLabels: auth.canEditLabels(user),
    },
    dbMode: db.getMode(),
    datasetMeta,
    kodeLabels: db.getKodeLabels(),
    uploadLogs: db.getUploadLogs(20),
    auditLogs: user.role === 'super_admin' ? db.getAuditLogs(30) : [],
    users: user.role === 'super_admin' ? db.listUsers() : [],
    data: scopedData,
  };
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    // Public health check
    if (pathname === '/api/health' && req.method === 'GET') {
      const { meta } = db.getAllDatasets();
      return sendJSON(res, 200, {
        ok: true,
        db: db.getMode(),
        uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
        datasets: Object.keys(meta),
      });
    }

    // Auth: current session
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = auth.getAuthenticatedUser(req);
      if (!user) return sendJSON(res, 200, { authenticated: false, serverMode: true });
      return sendJSON(res, 200, {
        authenticated: true,
        serverMode: true,
        user: {
          username: user.username,
          displayName: user.displayName,
          role: user.role,
          wilayahKode: user.wilayahKode,
          canUpload: auth.canUpload(user),
          canEditLabels: auth.canEditLabels(user),
        },
      });
    }

    // Auth: login
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJSONBody(req);
      const result = auth.loginUser(body.username, body.password);
      if (!result) {
        db.addAuditLog(String(body.username || 'unknown'), 'LOGIN_FAILED', 'Kredensial salah', clientIp(req));
        return sendJSON(res, 401, { error: 'Username atau password salah.' });
      }
      db.addAuditLog(result.user.username, 'LOGIN_OK', `Role: ${result.user.role}`, clientIp(req));
      return sendJSON(
        res,
        200,
        { ok: true, user: result.user },
        { 'Set-Cookie': auth.buildCookieHeader(req, result.token, false) }
      );
    }

    // Auth: logout
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const user = auth.getAuthenticatedUser(req);
      if (user) {
        db.deleteSession(user.token);
        db.addAuditLog(user.username, 'LOGOUT', '', clientIp(req));
      }
      return sendJSON(res, 200, { ok: true }, { 'Set-Cookie': auth.buildCookieHeader(req, '', true) });
    }

    // Protected API routes
    if (pathname.startsWith('/api/')) {
      const user = auth.getAuthenticatedUser(req);
      if (!user) return sendJSON(res, 401, { error: 'Sesi tidak valid. Silakan login terlebih dahulu.' });

      if (pathname === '/api/bootstrap' && req.method === 'GET') {
        return sendJSON(res, 200, buildBootstrapPayload(user));
      }

      if (pathname === '/api/upload' && req.method === 'POST') {
        if (!auth.canUpload(user)) {
          return sendJSON(res, 403, { error: 'Akun Anda tidak memiliki izin untuk mengunggah CSV.' });
        }
        const body = await readJSONBody(req);
        const fileName = path.basename(String(body.fileName || 'upload.csv')).replace(/[^a-zA-Z0-9._ -]/g, '_');
        const csvText = String(body.csvText || '');
        if (!csvText.trim()) return sendJSON(res, 400, { error: 'Isi file CSV kosong.' });

        const { key, parsed, rowCount } = etl.parseByType(body.type || 'auto', csvText, fileName);
        if (user.role === 'keuangan' && key !== 'cekDasis') {
          return sendJSON(res, 403, { error: 'Role keuangan hanya dapat mengunggah CEK DASIS perLOK.' });
        }

        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const savedRel = path.join('storage', 'uploads', `${stamp}_${key}_${fileName}`);
        fs.writeFileSync(path.join(__dirname, savedRel), csvText, 'utf8');

        db.upsertDataset(key, fileName, parsed, rowCount, user.username);
        db.addUploadLog({
          datasetKey: key,
          fileName,
          savedPath: savedRel,
          rowCount,
          status: 'OK',
          note: `Tersimpan permanen di ${db.getMode()}`,
          uploadedBy: user.username,
        });
        db.addAuditLog(user.username, 'UPLOAD_CSV', `${key}: ${fileName} (${rowCount} baris)`, clientIp(req));

        return sendJSON(res, 200, {
          ok: true,
          datasetKey: key,
          rowCount,
          bootstrap: buildBootstrapPayload(user),
        });
      }

      if (pathname === '/api/kode-labels' && req.method === 'POST') {
        if (!auth.canEditLabels(user)) {
          return sendJSON(res, 403, { error: 'Hanya Super Admin yang dapat mengubah master label kode.' });
        }
        const body = await readJSONBody(req);
        db.replaceKodeLabels(body.labels || {}, user.username);
        db.addAuditLog(user.username, 'UPDATE_KODE_LABELS', `${Object.keys(body.labels || {}).length} label`, clientIp(req));
        return sendJSON(res, 200, { ok: true, kodeLabels: db.getKodeLabels() });
      }

      if (pathname === '/api/users' && req.method === 'POST') {
        if (user.role !== 'super_admin') return sendJSON(res, 403, { error: 'Hanya Admin Master yang dapat mengelola akun.' });
        const body = await readJSONBody(req);
        const uname = String(body.username || '').trim().toLowerCase();
        const displayName = String(body.displayName || uname).trim();
        const pass = String(body.password || '');
        const role = ['super_admin', 'nasional', 'kepala_wilayah', 'keuangan'].includes(body.role) ? body.role : 'nasional';
        const wilayahKode = role === 'kepala_wilayah' ? String(body.wilayahKode || '').trim() : null;
        if (!/^[a-z0-9._-]{3,32}$/.test(uname)) return sendJSON(res, 400, { error: 'Username harus 3-32 karakter (huruf kecil, angka, titik, garis bawah).' });
        if (pass.length < 6) return sendJSON(res, 400, { error: 'Password minimal 6 karakter.' });

        if (db.getUserByUsername(uname)) {
          db.updateUserPassword(uname, auth.hashPassword(pass));
          db.addAuditLog(user.username, 'RESET_PASSWORD', uname, clientIp(req));
        } else {
          db.createUser({ username: uname, displayName, role, wilayahKode, passwordHash: auth.hashPassword(pass) });
          db.addAuditLog(user.username, 'CREATE_USER', `${uname} (${role})`, clientIp(req));
        }
        return sendJSON(res, 200, { ok: true, users: db.listUsers() });
      }

      if (pathname === '/api/users' && req.method === 'DELETE') {
        if (user.role !== 'super_admin') return sendJSON(res, 403, { error: 'Hanya Admin Master yang dapat menghapus akun.' });
        const body = await readJSONBody(req);
        const uname = String(body.username || '').trim().toLowerCase();
        if (!uname || uname === user.username || uname === 'masteradmin') {
          return sendJSON(res, 400, { error: 'Akun Admin Master atau akun yang sedang aktif tidak bisa dihapus.' });
        }
        db.deleteUserByUsername(uname);
        db.addAuditLog(user.username, 'DELETE_USER', uname, clientIp(req));
        return sendJSON(res, 200, { ok: true, users: db.listUsers() });
      }

      return sendJSON(res, 404, { error: 'Endpoint API tidak ditemukan.' });
    }

    // Static dashboard files (skip data.js when authenticated via server? Still serve for offline compatibility, or protect data.js!)
    if (pathname === '/data.js') {
      const user = auth.getAuthenticatedUser(req);
      if (!user) {
        // Do not expose static data bundle to unauthenticated visitors on production server!
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end('window.DASIS_DATA = null; window.DASIS_SERVER_MODE = true;\n');
      }
    }

    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const full = path.join(DASHBOARD_DIR, path.normalize(rel));
    if (!full.startsWith(DASHBOARD_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    fs.readFile(full, (err, content) => {
      if (err) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const ext = path.extname(full);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
      });
      res.end(content);
    });
  } catch (err) {
    console.error('[SERVER ERROR]', err.message);
    return sendJSON(res, 400, { error: err.message || 'Terjadi kesalahan pada server.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`DASIS Server (${db.getMode()}) listening on http://${HOST}:${PORT}`);
});
