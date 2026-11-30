import { listUsers, createUser, setPassword, roleAtLeast } from '../auth.js';
import { all, get, run, audit } from '../db.js';
import { loadContent } from '../content.js';
import { progressFor } from '../progress.js';

export default function registerAdminRoutes(app) {
  app.addHook('preHandler', async (request, reply) => {
    if (!request.url.startsWith('/api/admin/')) return;
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    if (!roleAtLeast(request.user.role, 'mentor')) {
      return reply.code(403).send({ error: 'Mentor role required' });
    }
  });

  app.get('/api/admin/users', async (request) => {
    const users = listUsers().map((user) => {
      const progress = progressFor(user.id);
      return {
        ...user,
        percent: progress.overall.percent,
        earned: progress.overall.earned,
        total: progress.overall.total,
      };
    });
    return { users };
  });

  app.post('/api/admin/users', async (request, reply) => {
    if (!roleAtLeast(request.user.role, 'admin')) return reply.code(403).send({ error: 'Admin role required' });
    const { username, displayName, email, role, password } = request.body ?? {};
    try {
      const id = createUser({ username, displayName, email, role, password });
      audit(request.user.id, 'user.create', username, role);
      return reply.code(201).send({ id });
    } catch (error) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.post('/api/admin/users/:userId/password', async (request, reply) => {
    if (!roleAtLeast(request.user.role, 'admin')) return reply.code(403).send({ error: 'Admin role required' });
    const userId = Number(request.params.userId);
    try {
      setPassword(userId, request.body?.password);
      audit(request.user.id, 'user.password.reset', String(userId));
      return { ok: true };
    } catch (error) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.post('/api/admin/users/:userId/active', async (request, reply) => {
    if (!roleAtLeast(request.user.role, 'admin')) return reply.code(403).send({ error: 'Admin role required' });
    const userId = Number(request.params.userId);
    const active = request.body?.active ? 1 : 0;
    if (userId === request.user.id && active === 0) {
      return reply.code(400).send({ error: 'You cannot deactivate your own account' });
    }
    run('UPDATE users SET active = ? WHERE id = ?', [active, userId]);
    if (!active) run('DELETE FROM sessions WHERE user_id = ?', [userId]);
    audit(request.user.id, active ? 'user.activate' : 'user.deactivate', String(userId));
    return { ok: true };
  });

  app.get('/api/admin/users/:userId/progress', async (request, reply) => {
    const userId = Number(request.params.userId);
    const user = get('SELECT id, username, display_name, role FROM users WHERE id = ?', [userId]);
    if (!user) return reply.code(404).send({ error: 'User not found' });
    const progress = progressFor(userId);
    const reveals = all(
      `SELECT r.task_id, r.reason, r.created_at, a.username AS actor
         FROM reveals r LEFT JOIN users a ON a.id = r.actor_id
        WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 100`,
      [userId],
    );
    return { user, progress, reveals };
  });

  app.get('/api/admin/audit', async (request) => {
    if (!roleAtLeast(request.user.role, 'admin')) return { entries: [] };
    const entries = all(
      `SELECT a.id, a.action, a.target, a.detail, a.created_at, u.username AS actor
         FROM audit a LEFT JOIN users u ON u.id = a.actor_id
        ORDER BY a.id DESC LIMIT 200`,
    );
    return { entries };
  });

  app.get('/api/admin/content', async (request, reply) => {
    if (!roleAtLeast(request.user.role, 'admin')) return reply.code(403).send({ error: 'Admin role required' });
    const content = loadContent({ force: true });
    return {
      modules: content.modules.map((module) => ({
        id: module.id,
        order: module.order,
        title: module.title,
        block: module.block,
        contentReady: module.contentReady,
        counts: module.counts,
        tasks: module.tasks.map((task) => ({ id: task.id, kind: task.kind, title: task.title })),
      })),
      warnings: content.warnings,
      totalWeight: content.totalWeight,
    };
  });
}
