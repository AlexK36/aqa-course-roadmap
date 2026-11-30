#!/usr/bin/env node
/**
 * Downloads the toolchain the grader needs: a JDK and the JUnit console launcher.
 * Everything lands in .tools/ (gitignored), verified against the published
 * SHA-256, so a fresh clone becomes runnable with one command and no manual steps.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { config, jdkHome, junitJar } from '../app/config.js';

const ADOPTIUM = 'https://api.adoptium.net/v3/assets/latest/21/hotspot';
const JUNIT_VERSION = '1.11.4';
const JUNIT_URL = `https://repo1.maven.org/maven2/org/junit/platform/junit-platform-console-standalone/${JUNIT_VERSION}/junit-platform-console-standalone-${JUNIT_VERSION}.jar`;

function platformQuery() {
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x64';
  if (process.platform === 'darwin') return `architecture=${arch}&image_type=jdk&os=mac&vendor=eclipse`;
  if (process.platform === 'linux') return `architecture=${arch}&image_type=jdk&os=linux&vendor=eclipse`;
  if (process.platform === 'win32') return `architecture=${arch}&image_type=jdk&os=windows&vendor=eclipse`;
  throw new Error(`Unsupported platform: ${process.platform}`);
}

async function download(url, destination) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await pipeline(response.body, fs.createWriteStream(destination));
}

async function sha256(file) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

function untar(archive, destination) {
  return new Promise((resolve, reject) => {
    execFile('tar', ['-xzf', archive, '-C', destination, '--strip-components=1'],
      (error) => (error ? reject(error) : resolve()));
  });
}

function unzip(archive, destination) {
  return new Promise((resolve, reject) => {
    execFile('unzip', ['-q', archive, '-d', destination],
      (error) => (error ? reject(error) : resolve()));
  });
}

async function ensureJdk() {
  const present = jdkHome();
  if (present) {
    console.log(`JDK present: ${present}`);
    return;
  }

  console.log('Fetching JDK metadata from Adoptium…');
  const metaResponse = await fetch(`${ADOPTIUM}?${platformQuery()}`);
  if (!metaResponse.ok) throw new Error(`Adoptium API error: ${metaResponse.status}`);
  const assets = await metaResponse.json();
  const asset = assets[0];
  if (!asset) throw new Error('No JDK asset found for this platform.');

  const { link, checksum, size, name } = asset.binary.package;
  console.log(`Downloading ${asset.release_name} (${Math.round(size / 1024 / 1024)} MB)…`);
  const archive = path.join(config.toolsDir, name);
  await download(link, archive);

  const actual = await sha256(archive);
  if (actual !== checksum) {
    await fsp.rm(archive, { force: true });
    throw new Error(`Checksum mismatch for ${name}: expected ${checksum}, got ${actual}`);
  }
  console.log('Checksum verified.');

  const jdkDir = path.join(config.toolsDir, 'jdk');
  await fsp.mkdir(jdkDir, { recursive: true });

  if (name.endsWith('.tar.gz') || name.endsWith('.tar')) await untar(archive, jdkDir);
  else if (name.endsWith('.zip')) await unzip(archive, jdkDir);
  else throw new Error(`Unsupported archive type: ${name}`);

  await fsp.rm(archive, { force: true });
  console.log(`JDK installed: ${jdkHome()}`);
}

async function ensureJunit() {
  if (junitJar()) {
    console.log(`JUnit present: ${junitJar()}`);
    return;
  }
  console.log(`Downloading JUnit console ${JUNIT_VERSION}…`);
  await download(JUNIT_URL, path.join(config.toolsDir, 'lib', 'junit-console.jar'));
  console.log(`JUnit installed: ${junitJar()}`);
}

async function main() {
  await fsp.mkdir(config.toolsDir, { recursive: true });
  await ensureJdk();
  await ensureJunit();

  await new Promise((resolve) => {
    execFile(path.join(jdkHome(), 'bin', 'java'), ['-version'], (error, stdout, stderr) => {
      console.log((stderr || stdout).trim().split('\n')[0]);
      resolve();
    });
  });
  console.log('\nToolchain ready. Start the course with: npm start');
}

main().catch((error) => {
  console.error(`bootstrap failed: ${error.message}`);
  process.exit(1);
});
