/**
 * The practice bench: a small banking service students test against from module 3
 * onwards. It exists so exercises have a real HTTP target with real persistence,
 * which a public demo API cannot provide (no reset, no deterministic data, no
 * failure injection).
 *
 * Deliberate design choices:
 *  - every write is idempotent when the caller supplies Idempotency-Key
 *  - `POST /__reset` restores seed data so every test run starts identical
 *  - `POST /__fault` injects a specific status code, for error-path exercises
 *  - all state lives in one SQLite file inside runs/, never in the course DB
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const nowIso = () => new Date().toISOString();

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id       TEXT PRIMARY KEY,
  owner    TEXT NOT NULL,
  currency TEXT NOT NULL,
  balance  INTEGER NOT NULL,
  blocked  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS transfers (
  id              TEXT PRIMARY KEY,
  from_account    TEXT NOT NULL,
  to_account      TEXT NOT NULL,
  amount          INTEGER NOT NULL,
  status          TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  created_at      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  topic      TEXT NOT NULL,
  payload    TEXT NOT NULL,
  consumed   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  pan_mask   TEXT NOT NULL,
  status     TEXT NOT NULL
);
`;

const SEED_ACCOUNTS = [
  { id: 'ACC-1', owner: 'IVANOV IVAN', currency: 'RUB', balance: 150000, blocked: 0 },
  { id: 'ACC-2', owner: 'PETROVA ANNA', currency: 'RUB', balance: 42000, blocked: 0 },
  { id: 'ACC-3', owner: 'SIDOROV OLEG', currency: 'RUB', balance: 0, blocked: 1 },
  { id: 'ACC-4', owner: 'IVANOV IVAN', currency: 'USD', balance: 1200, blocked: 0 },
];

const SEED_CARDS = [
  { id: 'CARD-1', account_id: 'ACC-1', pan_mask: '**** 4321', status: 'ACTIVE' },
  { id: 'CARD-2', account_id: 'ACC-2', pan_mask: '**** 8765', status: 'BLOCKED' },
];

export function createBench({ dbFile }) {
  if (dbFile !== ':memory:') {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  }
  const db = new DatabaseSync(dbFile);
  db.exec(SCHEMA);

  let faults = new Map(); // path suffix -> status code

  const reset = () => {
    db.exec('DELETE FROM accounts; DELETE FROM transfers; DELETE FROM events; DELETE FROM cards;');
    const insertAccount = db.prepare(
      'INSERT INTO accounts(id, owner, currency, balance, blocked) VALUES(?,?,?,?,?)',
    );
    for (const account of SEED_ACCOUNTS) {
      insertAccount.run(account.id, account.owner, account.currency, account.balance, account.blocked);
    }
    const insertCard = db.prepare('INSERT INTO cards(id, account_id, pan_mask, status) VALUES(?,?,?,?)');
    for (const card of SEED_CARDS) insertCard.run(card.id, card.account_id, card.pan_mask, card.status);
    faults = new Map();
  };

  reset();

  const all = (sql, params = []) => db.prepare(sql).all(...params).map(toPlain);
  const get = (sql, params = []) => {
    const row = db.prepare(sql).get(...params);
    return row === undefined ? null : toPlain(row);
  };
  const run = (sql, params = []) => db.prepare(sql).run(...params);

  const publish = (topic, payload) => {
    run('INSERT INTO events(topic, payload, created_at) VALUES(?,?,?)', [topic, JSON.stringify(payload), nowIso()]);
  };

  return {
    reset,
    db,

    setFault(routeSuffix, status) {
      if (status === null || status === undefined) faults.delete(routeSuffix);
      else faults.set(routeSuffix, Number(status));
    },

    faultFor(routeSuffix) {
      return faults.get(routeSuffix) ?? null;
    },

    accounts() {
      return all('SELECT * FROM accounts ORDER BY id');
    },

    account(id) {
      return get('SELECT * FROM accounts WHERE id = ?', [id]);
    },

    cards(accountId) {
      if (accountId) return all('SELECT * FROM cards WHERE account_id = ? ORDER BY id', [accountId]);
      return all('SELECT * FROM cards ORDER BY id');
    },

    transfers(fromAccount) {
      if (fromAccount) return all('SELECT * FROM transfers WHERE from_account = ? ORDER BY created_at DESC', [fromAccount]);
      return all('SELECT * FROM transfers ORDER BY created_at DESC');
    },

    transfer(id) {
      return get('SELECT * FROM transfers WHERE id = ?', [id]);
    },

    byIdempotencyKey(key) {
      return get('SELECT * FROM transfers WHERE idempotency_key = ?', [key]);
    },

    events(topic) {
      if (topic) return all('SELECT * FROM events WHERE topic = ? ORDER BY id', [topic]);
      return all('SELECT * FROM events ORDER BY id');
    },

    ackEvent(id) {
      const result = run('UPDATE events SET consumed = 1 WHERE id = ?', [id]);
      return result.changes > 0;
    },

    /**
     * Transfer money. Returns { status, body } so the HTTP layer stays thin and the
     * business rules are testable on their own.
     */
    transferMoney({ from, to, amount, idempotencyKey }) {
      if (idempotencyKey) {
        const existing = get('SELECT * FROM transfers WHERE idempotency_key = ?', [idempotencyKey]);
        if (existing) return { status: 200, body: existing, replayed: true };
      }

      if (!Number.isInteger(amount) || amount <= 0) {
        return { status: 422, body: { error: 'NEGATIVE_OR_ZERO_AMOUNT' } };
      }
      const source = get('SELECT * FROM accounts WHERE id = ?', [from]);
      const target = get('SELECT * FROM accounts WHERE id = ?', [to]);
      if (!source) return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } };
      if (!target) return { status: 404, body: { error: 'TARGET_NOT_FOUND' } };
      if (source.id === target.id) return { status: 422, body: { error: 'SAME_ACCOUNT' } };
      if (source.blocked || target.blocked) return { status: 409, body: { error: 'ACCOUNT_BLOCKED' } };
      if (source.currency !== target.currency) return { status: 422, body: { error: 'CURRENCY_MISMATCH' } };
      if (amount > source.balance) return { status: 422, body: { error: 'INSUFFICIENT_FUNDS' } };

      const id = `TR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      db.exec('BEGIN');
      try {
        run('UPDATE accounts SET balance = balance - ? WHERE id = ?', [amount, from]);
        run('UPDATE accounts SET balance = balance + ? WHERE id = ?', [amount, to]);
        run(
          'INSERT INTO transfers(id, from_account, to_account, amount, status, idempotency_key, created_at) VALUES(?,?,?,?,?,?,?)',
          [id, from, to, amount, 'COMPLETED', idempotencyKey ?? null, nowIso()],
        );
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }

      publish('transfer.completed', { id, from, to, amount });
      return { status: 201, body: get('SELECT * FROM transfers WHERE id = ?', [id]) };
    },

    stats() {
      const counts = get(`SELECT
          (SELECT COUNT(*) FROM accounts) AS accounts,
          (SELECT COUNT(*) FROM transfers) AS transfers,
          (SELECT COUNT(*) FROM events) AS events`);
      return counts;
    },
  };
}

function toPlain(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) out[key] = value;
  return out;
}

export const BENCH_ACCOUNTS = SEED_ACCOUNTS;
