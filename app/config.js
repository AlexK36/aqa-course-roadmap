import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, '..');

function envFlag(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return !['0', 'false', 'no', 'off'].includes(String(raw).toLowerCase());
}

export const config = {
  root: ROOT,
  port: Number(process.env.PORT || 4173),
  host: process.env.HOST || '0.0.0.0',
  dataDir: path.join(ROOT, 'data'),
  dbFile: process.env.DB_FILE || path.join(ROOT, 'data', 'aqa.db'),
  contentDir: path.join(ROOT, 'content'),
  webDir: path.join(ROOT, 'web'),
  toolsDir: path.join(ROOT, '.tools'),
  runsDir: path.join(ROOT, 'runs'),
  hiddenDir: path.join(ROOT, 'grader'),
  sessionTtlDays: 7,
  executorEnabled: envFlag('EXECUTOR_ENABLED', true),
  limits: {
    compileMs: 20000,
    runMs: 20000,
    heapMb: 256,
    maxFiles: 8,
    maxFileBytes: 64 * 1024,
    maxTotalBytes: 256 * 1024,
    keepAttemptsWithCode: 20,
  },
};

/**
 * Locate the JDK laid down by `npm run bootstrap`.
 * macOS archives nest everything under Contents/Home, so probe both layouts.
 */
export function jdkHome() {
  const candidates = [
    path.join(config.toolsDir, 'jdk', 'Contents', 'Home'),
    path.join(config.toolsDir, 'jdk'),
    process.env.JAVA_HOME || '',
  ].filter(Boolean);
  for (const candidate of candidates) {
    const javac = path.join(candidate, 'bin', 'javac');
    if (fs.existsSync(javac)) return candidate;
  }
  return null;
}

export function junitJar() {
  const jar = path.join(config.toolsDir, 'lib', 'junit-console.jar');
  return fs.existsSync(jar) ? jar : null;
}

export function ensureDirs() {
  for (const dir of [config.dataDir, config.runsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
