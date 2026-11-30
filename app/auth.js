import crypto from 'node:crypto';
import { config } from './config.js';
import { all, get, run, audit } from './db.js';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, n, r, p, saltB64, hashB64] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const id = crypto.randomBytes(8).toString('hex');
  const expires = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
  run('INSERT INTO sessions(id, user_id, token_hash, expires_at) VALUES(?,?,?,?)', [
    id,
    userId,
    tokenHash(token),
    expires.toISOString(),
  ]);
  run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", [userId]);
  return { token, expires };
}

export function destroySession(token) {
  if (!token) return;
  run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash(token)]);
}

export function userFromToken(token) {
  if (!token) return null;
  const row = get(
    `SELECT u.id, u.username, u.display_name, u.role, u.active, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
    [tokenHash(token)],
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash(token)]);
    return null;
  }
  if (!row.active) return null;
  run("UPDATE sessions SET last_seen_at = datetime('now') WHERE token_hash = ?", [tokenHash(token)]);
  return { id: row.id, username: row.username, displayName: row.display_name, role: row.role };
}

export function createUser({ username, displayName, email, role, password }) {
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/i.test(username)) {
    throw new Error('Username must be 3-32 chars: letters, digits, dot, dash, underscore.');
  }
  if (!['admin', 'mentor', 'student'].includes(role)) throw new Error('Unknown role.');
  if (String(password).length < 10) throw new Error('Password must be at least 10 characters.');
  const exists = get('SELECT id FROM users WHERE username = ?', [username]);
  if (exists) throw new Error(`User ${username} already exists.`);
  const result = run(
    'INSERT INTO users(username, display_name, email, role, password_hash) VALUES(?,?,?,?,?)',
    [username, displayName || username, email || null, role, hashPassword(password)],
  );
  return Number(result.lastInsertRowid);
}

export function setPassword(userId, password) {
  if (String(password).length < 10) throw new Error('Password must be at least 10 characters.');
  run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), userId]);
  run('DELETE FROM sessions WHERE user_id = ?', [userId]);
}

export function listUsers() {
  return all(
    `SELECT id, username, display_name, email, role, active, created_at, last_login_at
       FROM users ORDER BY role, username`,
  );
}

export function roleAtLeast(role, required) {
  const order = { student: 0, mentor: 1, admin: 2 };
  return (order[role] ?? -1) >= (order[required] ?? 99);
}

/**
 * Lesson access rule: a student only sees modules that are part of their track.
 * Admin and mentor see everything, so answering "is this visible" stays in one place.
 */
export function canSeeModule(user, module) {
  if (!user) return false;
  if (roleAtLeast(user.role, 'mentor')) return true;
  return module.content_ready === 1;
}

export function logLogin(userId, ok, detail = '') {
  audit(userId, ok ? 'login.ok' : 'login.fail', null, detail || null);
}
