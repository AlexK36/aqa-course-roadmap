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
};

/**
 * Serves the Vite production build from web/dist. Hashed /assets/* can be
 * cached; index.html must always revalidate so a new deploy is visible.
 */
export function registerStatic(app, rootDir) {
  app.get('/*', async (request, reply) => {
    const urlPath = decodeURIComponent(request.url.split('?')[0]);
    const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');

    const resolved = path.resolve(rootDir, relative);
    if (!resolved.startsWith(path.resolve(rootDir) + path.sep) && resolved !== path.resolve(rootDir)) {
      return reply.code(403).send('Forbidden');
    }

    let target = resolved;
    try {
      const stat = await fsp.stat(target);
      if (stat.isDirectory()) target = path.join(target, 'index.html');
    } catch {
      target = path.join(rootDir, 'index.html');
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

      const posix = path.relative(rootDir, target).split(path.sep).join('/');
      const hashedAsset = posix.startsWith('assets/');
      const isHtml = ext === '.html';
      const cacheControl = isHtml
        ? 'no-store'
        : hashedAsset
          ? 'public, max-age=31536000, immutable'
          : 'no-cache';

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
