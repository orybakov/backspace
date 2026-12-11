import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import type { FoundersBetaSummary } from '@backspace/shared';
import * as schema from '../db/schema.js';
import { signJwt } from '../utils/auth.js';
import { backfillFoundersAndMilestones, recordMeaningfulActivity } from '../utils/foundersAnalytics.js';
import { adminTelemetryRoutes } from './adminTelemetry.js';

let sqlite: Database.Database;
let testDb: ReturnType<typeof drizzle<typeof schema>>;
let app: FastifyInstance;
const now = Date.parse('2026-12-11T12:00:00Z');
const url = '/api/admin/analytics/founders';

vi.mock('../db/index.js', () => ({ getDb: () => testDb, getRawDb: () => sqlite, schema }));

function auth(id: string) {
  return { authorization: `Bearer ${signJwt({ userId: id, username: id })}` };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  sqlite = new Database(':memory:');
  testDb = drizzle(sqlite, { schema });
  migrate(testDb, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
  const insert = sqlite.prepare('INSERT INTO users (id, username, password_hash, created_at, is_admin) VALUES (?, ?, ?, ?, ?)');
  insert.run('admin', 'admin', 'test', now, 1);
  insert.run('member', 'member', 'test', now, 0);
  backfillFoundersAndMilestones(sqlite);
  recordMeaningfulActivity(sqlite, 'member', 'message', now);
  app = Fastify();
  await app.register(adminTelemetryRoutes);
});

afterEach(async () => {
  await app.close();
  sqlite.close();
  vi.useRealTimers();
});

describe('GET /api/admin/analytics/founders', () => {
  it('requires a token', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
  });

  it('denies a non-admin', async () => {
    expect((await app.inject({ method: 'GET', url, headers: auth('member') })).statusCode).toBe(403);
  });

  it('returns only the exact aggregate contract to an admin', async () => {
    const res = await app.inject({ method: 'GET', url, headers: auth('admin') });
    expect(res.statusCode).toBe(200);
    const expected: FoundersBetaSummary = {
      generatedAt: now, today: '2026-12-11',
      founders: { limit: 100, claimed: 2, remaining: 98 },
      funnel: { signedUp: 2, inviteRedeemed: 0, joinedSpace: 0, sentMessage: 1, joinedVoice: 0, claimedCosmetic: 0, activated24h: 1 },
      engagement: { dauMeaningful: 1, wauMeaningful: 1, activeSpaces7d: 0 },
      retention: { d1Eligible: 0, d1Retained: 0, d1Rate: null, d7Eligible: 0, d7Retained: 0, d7Rate: null },
    };
    expect(res.json()).toEqual(expected);
  });
});
