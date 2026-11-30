import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import Fastify from 'fastify';
import { config, jdkHome, junitJar } from './config.js';
import { getDb } from './db.js';
import { loadContent } from './content.js';
import { userFromToken } from './auth.js';
import registerAuthRoutes from './routes/auth.js';
import registerLearnRoutes from './routes/learn.js';
import registerAdminRoutes from './routes/admin.js';
import { registerStatic } from './static.js';
import { registerViteDev, isViteDev } from './vite-dev.js';
import { registerBench } from '../bench/routes.js';
import { syncContentToDb } from './sync.js';

export async function buildServer({ logger = false } = {}) {
  getDb();
  const content = loadContent();
  // Keep the tasks table in step with content/ so a newly authored module is
  // solvable immediately, without re-seeding and without touching student data.
  const sync = syncContentToDb(content);
  if (sync.addedModules > 0 || sync.addedTasks > 0) {
    app0log(logger, `content sync: +${sync.addedModules} modules, +${sync.addedTasks} tasks`);
  }

  const app = Fastify({
    logger,
    bodyLimit: 512 * 1024,
    trustProxy: true,
  });

  // Cookie parsing must be registered before the auth hook, because hook order
  // follows registration order: request.cookies is only filled by the plugin.
  await app.register(import('@fastify/cookie'));

  // The session cookie is httpOnly and SameSite=Lax: enough for a single-origin app
  // with no third-party embedding, and it survives a page refresh.
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (request) => {
    const token = request.cookies?.aqa_session ?? readBearer(request);
    request.user = userFromToken(token) ?? null;
    request.sessionToken = token ?? null;
  });

  for (const warning of content.warnings) app.log.warn(`content: ${warning}`);

  // SOAP carries text/xml, which Fastify does not parse by default. Registering a
  // pass-through parser keeps the raw envelope available to the bench handler.
  app.addContentTypeParser(
    ['text/xml', 'application/soap+xml'],
    { parseAs: 'string' },
    (request, body, done) => done(null, body),
  );

  registerAuthRoutes(app);
  registerLearnRoutes(app);
  registerAdminRoutes(app);
  registerBench(app);

  if (isViteDev()) {
    await registerViteDev(app);
  } else {
    const distDir = path.join(config.root, 'web', 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      app.log.warn('web/dist is missing. Run `npm run build` or start with `npm run dev`.');
    }
    registerStatic(app, distDir);
  }

  app.get('/api/health', async () => ({
    ok: true,
    executor: config.executorEnabled,
    jdk: Boolean(jdkHome()),
    junit: Boolean(junitJar()),
    modules: content.modules.length,
    ready: content.modules.filter((module) => module.contentReady === 1).length,
    warnings: content.warnings,
  }));

  // SPA fallback: every non-API path renders the shell, so deep links work.
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'Not found' });
    }
    const index = path.join(config.root, 'web', 'dist', 'index.html');
    if (!fs.existsSync(index)) {
      return reply.code(503).send({ error: 'Frontend is not built. Run npm run build or npm run dev.' });
    }
    return reply.type('text/html').send(fs.createReadStream(index));
  });

  app.setErrorHandler((error, request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
    if (status >= 500) app.log.error(error);
    return reply.code(status).send({ error: status >= 500 ? 'Internal error' : error.message });
  });

  return app;
}

function readBearer(request) {
  const header = request.headers.authorization ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  return header.slice(7).trim();
}

// A path with spaces must be URL-encoded before comparing against import.meta.url,
// otherwise `node app/server.js` silently skips listen() and exits 0.
function app0log(logger, message) {
  if (logger) {
    const level = typeof logger === 'object' ? logger.level : null;
    if (level) console.log(message);
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const app = await buildServer({ logger: { level: 'info' } });
  try {
    await app.listen({ port: config.port, host: config.host });
  } catch (error) {
    // A busy port is the common case when a dev server or tunnel is still running
    // from an earlier session. Node's raw message does not say what to do about it.
    if (error.code === 'EADDRINUSE') {
      console.error(`\nПорт ${config.port} уже занят другим процессом.\n`);
      console.error('Скорее всего запущен ещё один экземпляр сервера. Освободите порт:\n');
      console.error(`  lsof -nP -iTCP:${config.port} -sTCP:LISTEN     # кто держит порт`);
      console.error('  pkill -f "app/server.js"                      # остановить его\n');
      console.error(`Либо запустите на другом порту:  PORT=4174 npm start\n`);
      process.exit(1);
    }
    throw error;
  }

  // Report readiness from the same objects the routes use. Do not call app.inject()
  // here: Fastify's light-my-request dependency fails to load under ESM on Node 22.
  const readiness = loadContent();
  app.log.info(
    `aqa-course ready on http://127.0.0.1:${config.port} | modules=${readiness.modules.length} `
      + `ready=${readiness.modules.filter((m) => m.contentReady === 1).length} `
      + `jdk=${Boolean(jdkHome())} junit=${Boolean(junitJar())} executor=${config.executorEnabled}`,
  );
  if (!jdkHome() || !junitJar()) {
    app.log.warn('Toolchain incomplete: run `npm run bootstrap` to enable code execution.');
  }
  if (config.host === '0.0.0.0') {
    app.log.warn('Listening on 0.0.0.0: reachable from your local network. Use `npm run share` for a public URL.');
  }
}
