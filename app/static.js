import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

/**
 * Minimal static file handler. We deliberately avoid @fastify/static here: its
 * published build mixes CJS and ESM and fails to load on Node 22. Serving a
 * handful of asset extensions by hand is smaller than the workaround.
 */
/**
 * A content hash of the frontend files, injected into index.html as ?v=...
 * Without a build step, file names never change, so this is what makes a browser
 * fetch fresh app.js after a fix - including a browser that already cached the
 * broken version.
 */
function assetVersion(rootDir) {
  const hash = crypto.createHash('sha256');
  for (const name of ['app.js', 'styles.css']) {
    try {
      hash.update(fs.readFileSync(path.join(rootDir, name)));
    } catch {
      hash.update(name);
    }
  }
  return hash.digest('hex').slice(0, 10);
}

export function registerStatic(app, rootDir) {
  const version = assetVersion(rootDir);

  app.get('/*', async (request, reply) => {
    const urlPath = decodeURIComponent(request.url.split('?')[0]);
    const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');

    // Contain every request inside the web root: reject traversal attempts
    // before touching the filesystem.
    const resolved = path.resolve(rootDir, relative);
    if (!resolved.startsWith(path.resolve(rootDir) + path.sep)) {
      return reply.code(403).send('Forbidden');
    }

    let target = resolved;
    try {
      const stat = await fsp.stat(target);
      if (stat.isDirectory()) target = path.join(target, 'index.html');
    } catch {
      return reply.callNotFound();
    }

    try {
      const stat = await fsp.stat(target);
      if (!stat.isFile()) return reply.callNotFound();
      const ext = path.extname(target).toLowerCase();
      const type = MIME[ext] ?? 'application/octet-stream';
      const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;

      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).send();
      }

      // The app ships without a build step, so file names never change. An hour-long
      // max-age meant a browser kept running an old app.js after the code was fixed -
      // it looked like the bug came back. Everything except vendored assets must
      // revalidate on every load; the ETag keeps that cheap (304, no body).
      // index.html is templated: the asset version must match the current files.
      if (ext === '.html') {
        const html = await fsp.readFile(target, 'utf8');
        return reply
          .type(type)
          .header('cache-control', 'no-store')
          .send(html.replaceAll('__ASSET_VERSION__', version));
      }

      const isVendor = relative.split(path.sep).join('/').startsWith('vendor/');
      const cacheControl = isVendor
        ? 'public, max-age=604800, immutable'   // pinned third-party bundle
        : 'no-cache';                            // always revalidate app code

      return reply
        .type(type)
        .header('etag', etag)
        .header('cache-control', cacheControl)
        .header('last-modified', new Date(stat.mtimeMs).toUTCString())
        .send(fs.createReadStream(target));
    } catch {
      return reply.callNotFound();
    }
  });
}
