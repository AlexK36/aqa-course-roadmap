#!/usr/bin/env node
/**
 * Creates the pre-provisioned accounts. There is no self-registration: the course
 * is run by one author with a handful of students, so accounts are seeded and the
 * admin manages them from the panel.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, ensureDirs } from '../app/config.js';
import { getDb, get, run } from '../app/db.js';
import { createUser, setPassword } from '../app/auth.js';
import { loadContent } from '../app/content.js';
import { syncContentToDb } from '../app/sync.js';

ensureDirs();
getDb();

const secretsFile = path.join(config.dataDir, 'credentials.txt');

function randomPassword() {
  return crypto.randomBytes(12).toString('base64url');
}

const accounts = [
  { username: 'admin', displayName: 'Course author', role: 'admin', email: 'skorotaev99@mail.ru' },
  { username: 'mentor', displayName: 'Mentor', role: 'mentor' },
  { username: 'student', displayName: 'Student', role: 'student' },
];

const created = [];
const lines = [];

for (const account of accounts) {
  const existing = get('SELECT id FROM users WHERE username = ?', [account.username]);
  if (existing) {
    created.push({ ...account, status: 'exists' });
    continue;
  }
  const password = randomPassword();
  createUser({ ...account, password });
  created.push({ ...account, status: 'created' });
  lines.push(`${account.role.padEnd(8)} ${account.username.padEnd(10)} ${password}`);
}

// Bring module metadata in line with the content files.
const content = loadContent({ force: true });
syncContentToDb(content);

console.log('Accounts:');
for (const account of created) {
  console.log(`  ${account.role.padEnd(8)} ${account.username.padEnd(10)} ${account.status}`);
}

if (lines.length > 0) {
  fs.writeFileSync(
    secretsFile,
    [
      'Generated on first seed. Keep this file out of git (data/ is gitignored).',
      '',
      ...lines,
      '',
      'Change these passwords on first login via the account page.',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log(`\nPasswords written to ${path.relative(config.root, secretsFile)}`);
}

console.log(`\nContent: ${content.modules.length} modules, ${content.modules.filter((m) => m.contentReady).length} ready`);
for (const warning of content.warnings) console.log(`  warn: ${warning}`);
