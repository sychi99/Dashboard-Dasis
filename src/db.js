const fs = require('fs');
const path = require('path');

const STORAGE_DIR = path.resolve(__dirname, '..', 'storage');
const UPLOADS_DIR = path.join(STORAGE_DIR, 'uploads');
if (!fs.existsSync(STORAGE_DIR)) fs.mkdirSync(STORAGE_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (_) {
  DatabaseSync = null;
}

const DB_PATH = path.join(STORAGE_DIR, 'dasis.db');
const FALLBACK_PATH = path.join(STORAGE_DIR, 'dasis-fallback.json');

let mode = DatabaseSync ? 'sqlite' : 'json-fallback';
let sqliteDb = null;
let memStore = null;

function initDb() {
  if (DatabaseSync) {
    sqliteDb = new DatabaseSync(DB_PATH);
    sqliteDb.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        wilayah_kode TEXT,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS datasets (
        key TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        row_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kode_labels (
        kode TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS upload_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dataset_key TEXT NOT NULL,
        file_name TEXT NOT NULL,
        saved_path TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        status TEXT NOT NULL,
        note TEXT,
        uploaded_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        action TEXT NOT NULL,
        detail TEXT,
        ip TEXT,
        created_at TEXT NOT NULL
      );
    `);
  } else {
    if (fs.existsSync(FALLBACK_PATH)) {
      memStore = JSON.parse(fs.readFileSync(FALLBACK_PATH, 'utf8'));
    } else {
      memStore = { users: [], sessions: {}, datasets: {}, kode_labels: {}, upload_logs: [], audit_logs: [] };
      persistFallback();
    }
    console.warn('[DB] node:sqlite tidak tersedia (Node < 22.5). Menggunakan fallback JSON. Gunakan Docker image Node 22+ untuk SQLite native.');
  }
}

function persistFallback() {
  if (!memStore) return;
  const tmp = FALLBACK_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(memStore), 'utf8');
  fs.renameSync(tmp, FALLBACK_PATH);
}

// Users
function getUserByUsername(username) {
  if (sqliteDb) {
    return sqliteDb.prepare('SELECT * FROM users WHERE username = ?').get(username) || null;
  }
  return memStore.users.find(u => u.username === username) || null;
}

function getUserById(id) {
  if (sqliteDb) {
    return sqliteDb.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
  }
  return memStore.users.find(u => u.id === id) || null;
}

function listUsers() {
  if (sqliteDb) {
    return sqliteDb.prepare('SELECT id, username, display_name, role, wilayah_kode, created_at FROM users ORDER BY id ASC').all();
  }
  return memStore.users.map(u => ({
    id: u.id, username: u.username, display_name: u.display_name,
    role: u.role, wilayah_kode: u.wilayah_kode, created_at: u.created_at,
  }));
}

function deleteUserByUsername(username) {
  if (sqliteDb) {
    sqliteDb.prepare('DELETE FROM users WHERE username = ?').run(username);
  } else {
    memStore.users = memStore.users.filter(u => u.username !== username);
    persistFallback();
  }
}

function updateUserPassword(username, passwordHash) {
  if (sqliteDb) {
    sqliteDb.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(passwordHash, username);
  } else {
    const u = memStore.users.find(x => x.username === username);
    if (u) { u.password_hash = passwordHash; persistFallback(); }
  }
}

function countUsers() {
  if (sqliteDb) return sqliteDb.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  return memStore.users.length;
}

function createUser({ username, displayName, role, wilayahKode = null, passwordHash }) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    sqliteDb.prepare(`
      INSERT OR IGNORE INTO users (username, display_name, role, wilayah_kode, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(username, displayName, role, wilayahKode, passwordHash, now);
  } else if (!memStore.users.some(u => u.username === username)) {
    memStore.users.push({
      id: memStore.users.length + 1,
      username, display_name: displayName, role, wilayah_kode: wilayahKode,
      password_hash: passwordHash, created_at: now,
    });
    persistFallback();
  }
}

// Sessions
function createSession(token, userId, expiresAt) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    sqliteDb.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    sqliteDb.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(token, userId, expiresAt, now);
  } else {
    memStore.sessions[token] = { token, user_id: userId, expires_at: expiresAt, created_at: now };
    persistFallback();
  }
}

function getSession(token) {
  if (!token) return null;
  const now = new Date().toISOString();
  if (sqliteDb) {
    const row = sqliteDb.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
    if (!row || row.expires_at < now) {
      if (row) sqliteDb.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return row;
  }
  const s = memStore.sessions[token];
  if (!s || s.expires_at < now) {
    if (s) { delete memStore.sessions[token]; persistFallback(); }
    return null;
  }
  return s;
}

function deleteSession(token) {
  if (!token) return;
  if (sqliteDb) sqliteDb.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  else if (memStore.sessions[token]) { delete memStore.sessions[token]; persistFallback(); }
}

// Datasets
function upsertDataset(key, fileName, payloadObj, rowCount, updatedBy) {
  const now = new Date().toISOString();
  const json = JSON.stringify(payloadObj);
  if (sqliteDb) {
    sqliteDb.prepare(`
      INSERT INTO datasets (key, file_name, payload_json, row_count, updated_at, updated_by)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        file_name = excluded.file_name,
        payload_json = excluded.payload_json,
        row_count = excluded.row_count,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `).run(key, fileName, json, rowCount, now, updatedBy);
  } else {
    memStore.datasets[key] = { key, file_name: fileName, payload_json: json, row_count: rowCount, updated_at: now, updated_by: updatedBy };
    persistFallback();
  }
}

function getAllDatasets() {
  const out = {};
  const meta = {};
  if (sqliteDb) {
    const rows = sqliteDb.prepare('SELECT * FROM datasets').all();
    rows.forEach(r => {
      out[r.key] = JSON.parse(r.payload_json);
      meta[r.key] = { fileName: r.file_name, rowCount: r.row_count, updatedAt: r.updated_at, updatedBy: r.updated_by };
    });
  } else {
    Object.values(memStore.datasets).forEach(r => {
      out[r.key] = JSON.parse(r.payload_json);
      meta[r.key] = { fileName: r.file_name, rowCount: r.row_count, updatedAt: r.updated_at, updatedBy: r.updated_by };
    });
  }
  return { data: out, meta };
}

// Kode Labels
function getKodeLabels() {
  const out = {};
  if (sqliteDb) {
    sqliteDb.prepare('SELECT kode, label FROM kode_labels').all().forEach(r => { out[r.kode] = r.label; });
  } else {
    Object.assign(out, memStore.kode_labels || {});
  }
  return out;
}

function replaceKodeLabels(map, updatedBy) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    sqliteDb.exec('DELETE FROM kode_labels');
    const stmt = sqliteDb.prepare('INSERT INTO kode_labels (kode, label, updated_at, updated_by) VALUES (?, ?, ?, ?)');
    Object.entries(map || {}).forEach(([k, v]) => {
      const val = String(v || '').trim();
      if (val) stmt.run(k, val, now, updatedBy);
    });
  } else {
    memStore.kode_labels = {};
    Object.entries(map || {}).forEach(([k, v]) => {
      const val = String(v || '').trim();
      if (val) memStore.kode_labels[k] = val;
    });
    persistFallback();
  }
}

// Logs
function addUploadLog({ datasetKey, fileName, savedPath, rowCount, status, note, uploadedBy }) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    sqliteDb.prepare(`
      INSERT INTO upload_logs (dataset_key, file_name, saved_path, row_count, status, note, uploaded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(datasetKey, fileName, savedPath, rowCount, status, note || '', uploadedBy, now);
  } else {
    memStore.upload_logs.unshift({
      id: memStore.upload_logs.length + 1,
      dataset_key: datasetKey, file_name: fileName, saved_path: savedPath,
      row_count: rowCount, status, note: note || '', uploaded_by: uploadedBy, created_at: now,
    });
    memStore.upload_logs = memStore.upload_logs.slice(0, 100);
    persistFallback();
  }
}

function getUploadLogs(limit = 20) {
  if (sqliteDb) {
    return sqliteDb.prepare('SELECT * FROM upload_logs ORDER BY id DESC LIMIT ?').all(limit);
  }
  return memStore.upload_logs.slice(0, limit);
}

function addAuditLog(username, action, detail, ip = '') {
  const now = new Date().toISOString();
  if (sqliteDb) {
    sqliteDb.prepare('INSERT INTO audit_logs (username, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?)').run(username, action, detail || '', ip, now);
  } else {
    memStore.audit_logs.unshift({ id: memStore.audit_logs.length + 1, username, action, detail: detail || '', ip, created_at: now });
    memStore.audit_logs = memStore.audit_logs.slice(0, 200);
    persistFallback();
  }
}

function getAuditLogs(limit = 30) {
  if (sqliteDb) {
    return sqliteDb.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit);
  }
  return memStore.audit_logs.slice(0, limit);
}

module.exports = {
  STORAGE_DIR,
  UPLOADS_DIR,
  DB_PATH,
  getMode: () => mode,
  initDb,
  getUserByUsername,
  getUserById,
  listUsers,
  deleteUserByUsername,
  updateUserPassword,
  countUsers,
  createUser,
  createSession,
  getSession,
  deleteSession,
  upsertDataset,
  getAllDatasets,
  getKodeLabels,
  replaceKodeLabels,
  addUploadLog,
  getUploadLogs,
  addAuditLog,
  getAuditLogs,
};
