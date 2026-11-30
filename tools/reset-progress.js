#!/usr/bin/env node
/**
 * Wipes every trace of practice runs: attempts, progress, reveals, sessions and
 * audit entries. Accounts stay (so passwords in credentials.txt remain valid),
 * students simply start from zero.
 *
 * Needed because a demonstration or a debugging session leaves real answers in
 * the database, and a student logging in afterwards sees someone else's work.
 */
import { config, ensureDirs } from '../app/config.js';
import { getDb, run, all } from '../app/db.js';

const TABLES = ['attempts', 'progress', 'reveals', 'sessions', 'audit'];

function main() {
  ensureDirs();
  getDb();

  const before = Object.fromEntries(TABLES.map((table) => [table, count(table)]));
  const hasAnything = TABLES.some((table) => before[table] > 0);

  if (!hasAnything) {
    console.log('reset: nothing to clear, database is already clean');
    return;
  }

  console.log('reset: clearing practice data');
  for (const table of TABLES) {
    run(`DELETE FROM ${table}`);
    console.log(`  ${table.padEnd(10)} ${before[table]} -> 0`);
  }

  const users = all('SELECT username, role FROM users ORDER BY role, username');
  console.log(`\nAccounts kept (${users.length}):`);
  for (const user of users) console.log(`  ${user.role.padEnd(8)} ${user.username}`);
  console.log('\nPasswords are unchanged; see data/credentials.txt');
  console.log('Progress for every account is now 0%.');
}

function count(table) {
  const row = getDb().prepare(`SELECT COUNT(*) AS c FROM ${table}`).get();
  return Number(row.c);
}

main();
