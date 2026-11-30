#!/usr/bin/env node
/**
 * Guard against leaking internal context into a repository that may be shared.
 *
 * The course was written while studying internal materials. Even though the text
 * was rewritten from scratch, an accidental copy-paste of a hostname, an internal
 * space key or a colleague's name must never reach a commit, so this script scans
 * every tracked file and fails the build on a hit.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../app/config.js';

const RULES = [
  { id: 'internal-host', pattern: /alfaintra|alfabank|alfa-bank|moscow\.alfa/i, hint: 'internal hostname' },
  { id: 'internal-spaces', pattern: /\b(UCP|DAE|GPT)\b(?=[^a-zA-Z]|$)/, hint: 'internal Confluence space key' },
  { id: 'employer-name', pattern: /Альфа[\s-]?Банк|Альфа-Банк|alfagen/i, hint: 'employer name' },
  { id: 'internal-abbrev', pattern: /\bММБ\b|\bАБ\b(?![a-zA-Zа-яА-Я])/, hint: 'internal abbreviation' },
  { id: 'internal-grade', pattern: /матрица\s+QA/i, hint: 'reference to internal QA matrix' },
  { id: 'corp-email', pattern: /@alfabank\.ru/i, hint: 'corporate email' },
];

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.tools', '.npm-cache', 'data', 'tmp', 'runs', 'dist-site', 'dist', 'vendor',
]);
const TEXT_EXT = new Set([
  '.js', '.mjs', '.cjs', '.json', '.md', '.css', '.scss', '.html', '.txt', '.yml', '.yaml',
  '.java', '.sql', '.sh', '.ts', '.tsx',
]);

/** Vendor bundles contain third-party code: scan them by name only, not content. */
const VENDOR_WHITELIST = new Set(['vendor/codemirror.bundle.js']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.gitignore' && entry.name !== '.npmrc') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function main() {
  const files = walk(config.root);
  const hits = [];

  for (const file of files) {
    const relative = path.relative(config.root, file);
    if (VENDOR_WHITELIST.has(relative.split(path.sep).join('/'))) continue;
    if (!TEXT_EXT.has(path.extname(file).toLowerCase())) continue;

    let content;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }

    const lines = content.split('\n');
    for (const [index, line] of lines.entries()) {
      for (const rule of RULES) {
        if (rule.pattern.test(line)) {
          // This file documents the rules themselves, so it must name the patterns
          // without being flagged. Every other occurrence is a real hit.
          if (relative === path.join('tools', 'lint-leaks.js')) continue;
          hits.push({ file: relative, line: index + 1, rule: rule.id, hint: rule.hint, text: line.trim().slice(0, 120) });
        }
      }
    }
  }

  if (hits.length === 0) {
    console.log(`lint:leaks — clean (${files.length} files scanned)`);
    return;
  }

  console.error(`lint:leaks — ${hits.length} finding(s):\n`);
  for (const hit of hits) {
    console.error(`  ${hit.file}:${hit.line}  [${hit.rule}] ${hit.hint}`);
    console.error(`    ${hit.text}`);
  }
  console.error('\nRemove the internal reference before committing.');
  process.exit(1);
}

main();
