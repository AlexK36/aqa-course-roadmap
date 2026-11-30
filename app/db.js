import { DatabaseSync } from 'node:sqlite';
import { config, ensureDirs } from './config.js';

let db = null;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  email         TEXT,
  role          TEXT NOT NULL CHECK (role IN ('admin','mentor','student')),
  password_hash TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS modules (
  id           TEXT PRIMARY KEY,
  ord          INTEGER NOT NULL,
  block        TEXT NOT NULL,
  title        TEXT NOT NULL,
  goal         TEXT,
  grade_target TEXT,
  week_label   TEXT,
  content_ready INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tasks (
  id       TEXT PRIMARY KEY,
  module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  ord      INTEGER NOT NULL,
  kind     TEXT NOT NULL CHECK (kind IN ('question','small','big')),
  weight   INTEGER NOT NULL,
  title    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_module ON tasks(module_id);

CREATE TABLE IF NOT EXISTS attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  submitted  TEXT NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0,
  verdict    TEXT NOT NULL,
  report     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_attempts_user_task ON attempts(user_id, task_id, id DESC);

CREATE TABLE IF NOT EXISTS progress (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  best_score   INTEGER NOT NULL DEFAULT 0,
  best_verdict TEXT,
  revealed     INTEGER NOT NULL DEFAULT 0,
  attempts     INTEGER NOT NULL DEFAULT 0,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, task_id)
);

CREATE TABLE IF NOT EXISTS reveals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id    TEXT NOT NULL,
  actor_id   INTEGER NOT NULL,
  reason     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reveals_user ON reveals(user_id, task_id);

CREATE TABLE IF NOT EXISTS audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id   INTEGER,
  action     TEXT NOT NULL,
  target     TEXT,
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit(created_at DESC);

CREATE TABLE IF NOT EXISTS task_solutions (
  task_id    TEXT PRIMARY KEY,
  payload    TEXT NOT NULL
);
`;

export function getDb() {
  if (db) return db;
  ensureDirs();
  db = new DatabaseSync(config.dbFile);
  db.exec(SCHEMA);
  return db;
}

export function all(sql, params = []) {
  return getDb().prepare(sql).all(...params).map(plain);
}

export function get(sql, params = []) {
  const row = getDb().prepare(sql).get(...params);
  return row === undefined ? null : plain(row);
}

export function run(sql, params = []) {
  return getDb().prepare(sql).run(...params);
}

export function tx(fn) {
  const handle = getDb();
  handle.exec('BEGIN');
  try {
    const result = fn();
    handle.exec('COMMIT');
    return result;
  } catch (error) {
    handle.exec('ROLLBACK');
    throw error;
  }
}

/** node:sqlite returns null-prototype rows; normalise so JSON/API code is simple. */
function plain(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) out[key] = value;
  return out;
}

export function audit(actorId, action, target = null, detail = null) {
  run('INSERT INTO audit(actor_id, action, target, detail) VALUES(?,?,?,?)', [
    actorId,
    action,
    target,
    detail === null ? null : typeof detail === 'string' ? detail : JSON.stringify(detail),
  ]);
}
