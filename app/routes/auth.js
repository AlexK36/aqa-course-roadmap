import { hashPassword, verifyPassword, createSession, destroySession, logLogin, userFromToken } from '../auth.js';
import { get, audit } from '../db.js';
import { config } from '../config.js';

const COOKIE = 'aqa_session';

export default function registerAuthRoutes(app) {
  app.post('/api/auth/login', async (request, reply) => {
    const { username, password } = request.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return reply.code(400).send({ error: 'username and password are required' });
    }

    const user = get('SELECT * FROM users WHERE username = ?', [username.trim()]);
    const ok = user && user.active && verifyPassword(password, user.password_hash);

    if (!ok) {
      logLogin(user?.id ?? null, false, username);
      // Same message and same timing-ish path for unknown user and wrong password.
      return reply.code(401).send({ error: 'Invalid username or password' });
    }

    const session = createSession(user.id);
    logLogin(user.id, true, username);
    return reply
      .setCookie(COOKIE, session.token, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        expires: session.expires,
        secure: false, // localhost / tunnel over http; TLS is terminated by the tunnel
      })
      .send({ user: publicUser(user) });
  });

  app.post('/api/auth/logout', async (request, reply) => {
    destroySession(request.sessionToken);
    return reply.clearCookie(COOKIE, { path: '/' }).send({ ok: true });
  });

  app.get('/api/auth/me', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    return { user: request.user };
  });

  app.post('/api/auth/password', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const { currentPassword, newPassword } = request.body ?? {};
    const row = get('SELECT password_hash FROM users WHERE id = ?', [request.user.id]);
    if (!verifyPassword(String(currentPassword ?? ''), row.password_hash)) {
      return reply.code(403).send({ error: 'Current password is wrong' });
    }
    if (String(newPassword ?? '').length < 10) {
      return reply.code(400).send({ error: 'New password must be at least 10 characters' });
    }
    const { run } = await import('../db.js');
    run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(newPassword), request.user.id]);
    audit(request.user.id, 'password.change', request.user.username);
    return { ok: true };
  });
}

function publicUser(user) {
  return { id: user.id, username: user.username, displayName: user.display_name, role: user.role };
}
