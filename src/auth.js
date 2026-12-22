const crypto = require('crypto');
const db = require('./db');

const COOKIE_NAME = 'dasis_sid';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function seedDefaultUsers() {
  const masterUser = String(process.env.MASTER_ADMIN_USERNAME || 'masteradmin').trim().toLowerCase();
  const masterPass = process.env.MASTER_ADMIN_PASSWORD || 'MasterDasis2026!';
  if (!db.getUserByUsername(masterUser)) {
    db.createUser({
      username: masterUser,
      displayName: 'Admin Master',
      role: 'super_admin',
      wilayahKode: null,
      passwordHash: hashPassword(masterPass),
    });
    console.log(`[AUTH] Akun Admin Master disiapkan: ${masterUser} (super_admin).`);
  }

  if (!db.getUserByUsername('viewer')) {
    db.createUser({
      username: 'viewer',
      displayName: 'Pengguna (Baca Saja)',
      role: 'nasional',
      wilayahKode: null,
      passwordHash: hashPassword(process.env.VIEWER_PASSWORD || 'viewer123'),
    });
  }

  if (db.countUsers() > 2) return;
  const adminPass = process.env.ADMIN_PASSWORD || 'AdminDasis2026!';
  const direksiPass = process.env.DIREKSI_PASSWORD || 'Direksi2026!';
  const wilPass = process.env.WILAYAH_PASSWORD || 'Cendana2026!';

  db.createUser({
    username: 'admin',
    displayName: 'Super Admin',
    role: 'super_admin',
    wilayahKode: null,
    passwordHash: hashPassword(adminPass),
  });
  db.createUser({
    username: 'direksi',
    displayName: 'Manajemen Nasional',
    role: 'nasional',
    wilayahKode: null,
    passwordHash: hashPassword(direksiPass),
  });
  db.createUser({
    username: 'wilayah961',
    displayName: 'Kepala Wilayah Cendana Plus',
    role: 'kepala_wilayah',
    wilayahKode: '961',
    passwordHash: hashPassword(wilPass),
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx < 0) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  });
  return out;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const session = db.getSession(token);
  if (!session) return null;
  const user = db.getUserById(session.user_id);
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    wilayahKode: user.wilayah_kode || null,
    token,
  };
}

function loginUser(username, password) {
  const user = db.getUserByUsername(String(username || '').trim().toLowerCase());
  if (!user) return null;
  if (!verifyPassword(String(password || ''), user.password_hash)) return null;
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.createSession(token, user.id, expiresAt);
  return {
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
      wilayahKode: user.wilayah_kode || null,
    },
  };
}

function buildCookieHeader(req, token, clear = false) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || process.env.FORCE_SECURE_COOKIE === 'true';
  const parts = [
    `${COOKIE_NAME}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function canUpload(user) {
  return user && (user.role === 'super_admin' || user.role === 'keuangan');
}

function canEditLabels(user) {
  return user && user.role === 'super_admin';
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  seedDefaultUsers,
  getAuthenticatedUser,
  loginUser,
  buildCookieHeader,
  canUpload,
  canEditLabels,
};
