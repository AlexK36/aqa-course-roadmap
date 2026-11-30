import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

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
export function registerStatic(app, rootDir) {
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

      const cacheControl = ext === '.html'
        ? 'no-cache'
        : 'public, max-age=3600';

      return reply
        .type(type)
        .header('etag', etag)
        .header('cache-control', cacheControl)
        .send(fs.createReadStream(target));
    } catch {
      return reply.callNotFound();
    }
  });
}
