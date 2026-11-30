import path from 'node:path';
import { config } from './config.js';

/**
 * Vite in middleware mode on the same port as the API, so the session cookie
 * stays first-party and there is no CORS surface in development.
 */
export async function registerViteDev(app) {
  const middie = await import('@fastify/middie');
  await app.register(middie.default);
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: path.join(config.root, 'web'),
    configFile: path.join(config.root, 'web/vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

export function isViteDev() {
  return process.env.VITE_DEV === '1';
}
