import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, eq, isNull } from 'drizzle-orm';
import { PASSWORD_MIN_LENGTH } from '@backspace/shared/src/constants.js';
import { getDb, schema } from '../db/index.js';
import { authenticate, hashPassword, verifyPassword } from '../utils/auth.js';
import { connectionManager } from '../ws/handler.js';

type Body = { Body: Record<string, unknown> };
type User = typeof schema.users.$inferSelect;
type Purpose = 'bind' | 'reset';
type Challenge = {
  digest: Buffer;
  email: string;
  passwordHash: string;
  attempts: number;
  sent: number;
};
const ttl = 15 * 60_000;
const prefix = '/api/auth/recovery';
const config = { rateLimit: { max: 5, timeWindow: '15 minutes' } };
const privateRoute = { preHandler: authenticate, config };
const ok = { ok: true };
const fail = (reply: FastifyReply) => reply.code(400).send({ error: 'Recovery failed' });
const digest = (code: string) => createHash('sha256').update(code).digest();

function address(value: unknown) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(email) ? email : null;
}

function localUser(id: string) {
  const { users } = schema;
  return getDb().select().from(users).where(and(eq(users.id, id), isNull(users.homeInstance), eq(users.isDeleted, 0))).get();
}

async function reauthenticate(id: string, password: unknown) {
  const user = localUser(id);
  if (!user || typeof password !== 'string' || !password || !await verifyPassword(password, user.passwordHash)) return;
  if (localUser(id)?.passwordHash === user.passwordHash) return user;
}

function verified(id: string) {
  const { recoveryEmails } = schema;
  return getDb().select().from(recoveryEmails).where(eq(recoveryEmails.userId, id)).get()?.email ?? null;
}

function lookup(body: Body['Body']) {
  const email = address(body?.email);
  if (!email || typeof body.username !== 'string') return;
  const { users, recoveryEmails } = schema;
  return getDb().select({ user: users }).from(users).innerJoin(recoveryEmails, eq(users.id, recoveryEmails.userId))
    .where(and(eq(users.username, body.username.trim().toLowerCase()), eq(recoveryEmails.email, email),
      isNull(users.homeInstance), eq(users.isDeleted, 0))).get()?.user;
}

export async function recoveryRoutes(app: FastifyInstance) {
  const key = process.env.RECOVERY_RESEND_KEY?.trim();
  const from = process.env.RECOVERY_FROM?.trim();
  app.get(prefix, async () => ({ enabled: Boolean(key && from) }));
  if (!key || !from) return;

  // Single-process SQLite server. Restarting deliberately expires pending codes.
  const pending = new Map<string, Challenge>();
  const cleanup = setInterval(() => {
    for (const [id, entry] of pending) if (entry.sent + ttl <= Date.now()) pending.delete(id);
  }, 60_000).unref();
  app.addHook('onClose', async () => { clearInterval(cleanup); });

  function invalidate(id: string) {
    pending.delete(`bind:${id}`);
    pending.delete(`reset:${id}`);
  }

  async function issue(user: User, email: string, purpose: Purpose) {
    const id = `${purpose}:${user.id}`;
    const existing = pending.get(id);
    if (existing && existing.passwordHash === user.passwordHash && Date.now() - existing.sent < 60_000) {
      return purpose === 'reset';
    }
    const code = randomBytes(6).toString('hex');
    const entry = { digest: digest(code), email, passwordHash: user.passwordHash, attempts: 5, sent: Date.now() };
    pending.set(id, entry);
    const subject = purpose === 'bind' ? 'Shwift: подтверждение почты' : 'Shwift: восстановление пароля';
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], subject,
          text: `${subject}\n\nКод: ${code}\n\nДействует 15 минут. Никому не передавайте код. Если вы не отправляли запрос, проигнорируйте письмо.` }),
      });
      await response.body?.cancel();
      if (response.ok) return true;
    } catch { /* Never log the provider payload or credentials. */ }
    app.log.warn('Recovery email delivery failed');
    if (pending.get(id) === entry) {
      if (existing && existing.sent + ttl > Date.now()) pending.set(id, existing);
      else pending.delete(id);
    }
    return false;
  }

  function check(user: User, purpose: Purpose, code: unknown) {
    const entry = pending.get(`${purpose}:${user.id}`);
    if (!entry || entry.passwordHash !== user.passwordHash || entry.sent + ttl <= Date.now()
      || entry.attempts <= 0 || typeof code !== 'string') return;
    entry.attempts--;
    if (timingSafeEqual(entry.digest, digest(code.trim().toLowerCase()))) return entry;
  }

  app.get(`${prefix}/email`, { preHandler: authenticate }, async (request, reply) => {
    if (!localUser(request.userId)) return fail(reply);
    return reply.header('Cache-Control', 'no-store').send({ email: verified(request.userId) });
  });

  app.post<Body>(`${prefix}/bind`, privateRoute, async (request, reply) => {
    const email = address(request.body?.email);
    const user = await reauthenticate(request.userId, request.body?.currentPassword);
    if (!user) return reply.code(403).send({ error: 'Incorrect password' });
    if (!email || !await issue(user, email, 'bind')) return fail(reply);
    return ok;
  });

  app.post<Body>(`${prefix}/verify`, privateRoute, async (request, reply) => {
    const user = localUser(request.userId);
    const entry = user && check(user, 'bind', request.body?.code);
    if (!entry) return fail(reply);
    const { recoveryEmails } = schema;
    getDb().insert(recoveryEmails).values({ userId: request.userId, email: entry.email })
      .onConflictDoUpdate({ target: recoveryEmails.userId, set: { email: entry.email } }).run();
    invalidate(request.userId);
    return reply.header('Cache-Control', 'no-store').send({ ok: true, email: entry.email });
  });

  app.post<Body>(`${prefix}/remove`, privateRoute, async (request, reply) => {
    const user = await reauthenticate(request.userId, request.body?.currentPassword);
    if (!user) return reply.code(403).send({ error: 'Incorrect password' });
    getDb().delete(schema.recoveryEmails).where(eq(schema.recoveryEmails.userId, user.id)).run();
    invalidate(user.id);
    return ok;
  });

  app.post<Body>(`${prefix}/request`, { config }, async (request, reply) => {
    // Both the response and its timing must be independent of mail delivery.
    const user = lookup(request.body);
    reply.send(ok);
    const email = address(request.body?.email);
    if (user && email) void issue(user, email, 'reset');
    return reply;
  });

  app.post<Body>(`${prefix}/reset`, { config }, async (request, reply) => {
    const password = request.body?.newPassword;
    if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) return fail(reply);
    const user = lookup(request.body);
    if (!user) return fail(reply);
    const entry = check(user, 'reset', request.body.code);
    if (!entry || entry.email !== address(request.body.email)) return fail(reply);
    const passwordHash = await hashPassword(password);
    // Re-check after async hashing: a parallel reset, rebind or unlink wins once.
    if (pending.get(`reset:${user.id}`) !== entry || entry.sent + ttl <= Date.now() || verified(user.id) !== entry.email) return fail(reply);
    const { users } = schema;
    const result = getDb().update(users).set({ passwordHash, passwordChangedAt: Date.now() })
      .where(and(eq(users.id, user.id), eq(users.passwordHash, user.passwordHash),
        isNull(users.homeInstance), eq(users.isDeleted, 0))).run();
    if (!result.changes) return fail(reply);
    invalidate(user.id);
    connectionManager.forceDisconnectUser(user.id);
    return ok;
  });
}
