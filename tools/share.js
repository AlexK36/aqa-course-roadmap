#!/usr/bin/env node
/**
 * Exposes the local course through a free Cloudflare Quick Tunnel, so a student
 * can open it from another machine without a paid VPS.
 *
 * Requires the `cloudflared` binary. There is deliberately no npm dependency: the
 * tunnel is an optional convenience, and the course itself runs offline.
 */
import { spawn } from 'node:child_process';
import { config } from '../app/config.js';

const target = `http://127.0.0.1:${config.port}`;

function which(binary) {
  return new Promise((resolve) => {
    const child = spawn(process.platform === 'win32' ? 'where' : 'which', [binary]);
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('close', (code) => resolve(code === 0 ? out.trim().split('\n')[0] : null));
    child.on('error', () => resolve(null));
  });
}

async function main() {
  const binary = await which('cloudflared');
  if (!binary) {
    console.error('cloudflared not found.\n');
    console.error('Install it first, then re-run `npm run share`:');
    console.error('  macOS:  brew install cloudflared');
    console.error('  Linux:  https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/');
    console.error('\nAlternative without a tunnel: open the app from another device on the same network');
    console.error(`using http://<your-lan-ip>:${config.port} (the server already listens on 0.0.0.0).`);
    process.exit(1);
  }

  console.log(`Starting a Quick Tunnel to ${target} …`);
  console.log('The public URL appears below and changes on every restart.\n');

  const child = spawn(binary, ['tunnel', '--url', target], { stdio: ['ignore', 'pipe', 'pipe'] });

  const relay = (chunk) => {
    const text = chunk.toString();
    process.stdout.write(text);
    const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (match) {
      console.log('\n' + '='.repeat(64));
      console.log(`Public URL: ${match[0]}`);
      console.log('Anyone with this URL can reach your local server while it runs.');
      console.log('='.repeat(64) + '\n');
    }
  };

  child.stdout.on('data', relay);
  child.stderr.on('data', relay);
  child.on('close', (code) => {
    console.log(`\nTunnel closed (exit ${code}).`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      child.kill('SIGTERM');
      process.exit(0);
    });
  }
}

main();
