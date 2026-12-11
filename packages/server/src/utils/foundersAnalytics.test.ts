import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import { assignFounderNumber, backfillFoundersAndMilestones, getFoundersBetaSummary, recordMeaningfulActivity, recordUserSignup } from './foundersAnalytics.js';

let sqlite: Database.Database;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const today = '2026-12-11';

function user(id: string, day = today, home: string | null = null, deleted = 0): void {
  sqlite.prepare('INSERT INTO users (id, username, password_hash, created_at, home_instance, is_deleted) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, id, 'test', ms(day), home, deleted);
}

function activity(id: string, kind: Parameters<typeof recordMeaningfulActivity>[2], day: string, offset = 0): void {
  recordMeaningfulActivity(sqlite, id, kind, ms(day) + offset);
}

beforeEach(() => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  migrate(drizzle(sqlite), { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
});
afterEach(() => sqlite.close());

describe('Founders 100', () => {
  it('allocates at most 100 numbers and never reissues a tombstoned slot', () => {
    for (let i = 1; i <= 101; i++) {
      user(`user-${i}`);
      assignFounderNumber(sqlite, `user-${i}`);
    }
    assignFounderNumber(sqlite, 'user-1');
    sqlite.prepare('UPDATE users SET is_deleted = 1 WHERE id = ?').run('user-1');
    user('new');
    assignFounderNumber(sqlite, 'new');
    backfillFoundersAndMilestones(sqlite);
    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('user-1')).toEqual({ founder_number: 1 });
    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('user-100')).toEqual({ founder_number: 100 });
    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('user-101')).toEqual({ founder_number: null });
    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('new')).toEqual({ founder_number: null });
    expect(getFoundersBetaSummary(sqlite, today).founders).toEqual({ limit: 100, claimed: 100, remaining: 0 });
  });

  it('ignores remote and deleted users even before the cap and allocates after MAX', () => {
    user('remote', today, 'https://remote.invalid');
    user('deleted', today, null, 1);
    user('local');
    for (const id of ['remote', 'deleted', 'local']) {
      assignFounderNumber(sqlite, id);
      recordUserSignup(sqlite, id, { createdAt: ms(today), inviteRedeemed: true });
      activity(id, 'message', today);
    }
    expect(sqlite.prepare('SELECT user_id FROM user_daily_activity').all()).toEqual([{ user_id: 'local' }]);
    expect(sqlite.prepare('SELECT user_id FROM user_activation_milestones').all()).toEqual([{ user_id: 'local' }]);
    sqlite.prepare('UPDATE users SET founder_number = 8, is_deleted = 1 WHERE id = ?').run('local');
    user('next');
    assignFounderNumber(sqlite, 'next');
    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('next')).toEqual({ founder_number: 9 });
    expect(getFoundersBetaSummary(sqlite, today)).toMatchObject({ founders: { claimed: 2, remaining: 91 }, funnel: { signedUp: 0 }, engagement: { dauMeaningful: 0, wauMeaningful: 0 } });
    user('cap');
    sqlite.prepare('UPDATE users SET founder_number = 100 WHERE id = ?').run('cap');
    expect(getFoundersBetaSummary(sqlite, today).founders).toEqual({ limit: 100, claimed: 3, remaining: 0 });
  });

  it('excludes detached federated accounts across detach -> backfill -> reattach', () => {
    user('local');
    user('detached');
    sqlite.prepare(`
      UPDATE users
      SET detached_home_instance = 'https://former.invalid', detached_home_user_id = 'remote-1', federation_home_orphaned = 1
      WHERE id = 'detached'
    `).run();

    assignFounderNumber(sqlite, 'detached');
    recordUserSignup(sqlite, 'detached', { createdAt: ms(today), inviteRedeemed: true });
    activity('detached', 'message', today);
    backfillFoundersAndMilestones(sqlite);

    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('detached')).toEqual({ founder_number: null });
    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('local')).toEqual({ founder_number: 1 });
    expect(sqlite.prepare('SELECT user_id FROM user_activation_milestones').all()).toEqual([{ user_id: 'local' }]);
    expect(sqlite.prepare('SELECT user_id FROM user_daily_activity').all()).toEqual([]);

    sqlite.prepare(`
      UPDATE users
      SET home_instance = 'https://former.invalid', home_user_id = 'remote-2',
          detached_home_instance = NULL, detached_home_user_id = NULL, federation_home_orphaned = 0
      WHERE id = 'detached'
    `).run();
    backfillFoundersAndMilestones(sqlite);

    expect(sqlite.prepare('SELECT founder_number FROM users WHERE id = ?').get('detached')).toEqual({ founder_number: null });
    expect(getFoundersBetaSummary(sqlite, today)).toMatchObject({
      founders: { claimed: 1, remaining: 99 },
      funnel: { signedUp: 1 },
    });
  });
});

describe('local analytics', () => {
  it('keeps first timestamps and merges daily flags without counting space joins as activity', () => {
    user('a');
    recordUserSignup(sqlite, 'a', { createdAt: ms(today), inviteRedeemed: true });
    recordUserSignup(sqlite, 'a', { createdAt: ms(today) + 1, inviteRedeemed: false });
    activity('a', 'space_join', today, 1);
    expect(sqlite.prepare('SELECT * FROM user_daily_activity').all()).toEqual([]);
    activity('a', 'message', today, 2);
    activity('a', 'message', today, 3);
    activity('a', 'voice', today, 4);
    activity('a', 'shop_claim', today, 5);
    expect(sqlite.prepare('SELECT * FROM user_activation_milestones').get()).toEqual({
      user_id: 'a', signed_up_at: ms(today), invite_redeemed_at: ms(today),
      first_space_join_at: ms(today) + 1, first_message_at: ms(today) + 2,
      first_voice_at: ms(today) + 4, first_shop_claim_at: ms(today) + 5,
    });
    expect(sqlite.prepare('SELECT * FROM user_daily_activity').all()).toEqual([
      { user_id: 'a', day: today, sent_message: 1, joined_voice: 1, shop_action: 1 },
    ]);
  });

  it('counts funnel, UTC retention and engagement, not shop-only or system activity', () => {
    user('a', '2026-12-04');
    user('b', '2026-12-04');
    user('c', '2026-12-10');
    user('d', today);
    user('e', '2026-12-09');
    user('remote', '2026-12-04', 'https://remote.invalid');
    user('deleted', '2026-12-04');
    backfillFoundersAndMilestones(sqlite);
    activity('a', 'message', '2026-12-05'); // exactly 24h, D1 and week start
    activity('a', 'voice', today); // D7
    activity('b', 'shop_claim', '2026-12-05'); // neither D1 nor WAU
    activity('b', 'space_join', '2026-12-05');
    activity('c', 'voice', today, 1); // D1, after 24h
    activity('d', 'shop_claim', today); // not meaningful
    activity('e', 'message', '2026-12-12'); // future day, excluded from WAU
    activity('deleted', 'voice', today);
    sqlite.prepare('UPDATE users SET is_deleted = 1 WHERE id = ?').run('deleted');
    sqlite.prepare('INSERT INTO user_daily_activity (user_id, day, sent_message) VALUES (?, ?, 1)').run('remote', today);
    sqlite.prepare('INSERT INTO user_activation_milestones (user_id, signed_up_at, first_message_at) VALUES (?, ?, ?)')
      .run('remote', ms('2026-12-04'), ms('2026-12-04'));
    const space = sqlite.prepare('INSERT INTO spaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)');
    const channel = sqlite.prepare("INSERT INTO channels (id, space_id, name, type, created_at) VALUES (?, ?, ?, 'text', ?)");
    for (const id of ['active', 'single', 'system', 'old', 'future']) {
      space.run(id, id, 'a', ms('2026-12-01'));
      channel.run(id, id, id, ms('2026-12-01'));
    }
    const insert = sqlite.prepare('INSERT INTO messages (id, channel_id, user_id, type, created_at) VALUES (?, ?, ?, ?, ?)');
    let id = 0;
    const message = (spaceId: string, author: string, when: number, type = 'user') => insert.run(String(++id), spaceId, author, type, when);
    message('active', 'a', ms('2026-12-05'));
    message('active', 'c', ms('2026-12-12') - 1);
    message('single', 'a', ms(today));
    message('single', 'a', ms(today));
    message('single', 'remote', ms(today));
    message('single', 'deleted', ms(today));
    message('system', 'a', ms(today));
    message('system', 'c', ms(today), 'system');
    message('old', 'a', ms(today));
    message('old', 'c', ms('2026-12-05') - 1);
    message('future', 'a', ms(today));
    message('future', 'c', ms('2026-12-12'));
    expect(getFoundersBetaSummary(sqlite, today)).toEqual({
      generatedAt: expect.any(Number), today,
      founders: { limit: 100, claimed: 6, remaining: 94 },
      funnel: { signedUp: 5, inviteRedeemed: 0, joinedSpace: 1, sentMessage: 2, joinedVoice: 2, claimedCosmetic: 2, activated24h: 1 },
      engagement: { dauMeaningful: 2, wauMeaningful: 2, activeSpaces7d: 1 },
      retention: { d1Eligible: 4, d1Retained: 2, d1Rate: 0.5, d7Eligible: 2, d7Retained: 1, d7Rate: 0.5 },
    });
  });

  it('reports null retention until cohorts mature and handles missing analytics tables', () => {
    user('a');
    activity('a', 'message', today);
    expect(getFoundersBetaSummary(sqlite, today).retention).toEqual({
      d1Eligible: 0, d1Retained: 0, d1Rate: null, d7Eligible: 0, d7Retained: 0, d7Rate: null,
    });
    sqlite.exec('DROP TABLE user_daily_activity');
    expect(() => activity('a', 'voice', today)).not.toThrow();
    expect(sqlite.prepare('SELECT first_voice_at FROM user_activation_milestones').get()).toEqual({ first_voice_at: null });
  });

  it('recovers missing historical milestones on backfill without overwriting known timestamps', () => {
    user('a', '2026-12-01');
    recordUserSignup(sqlite, 'a', { createdAt: ms('2026-12-01'), inviteRedeemed: false });
    sqlite.prepare('INSERT INTO spaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)').run('sp-1', 'Space', 'a', ms('2026-12-01'));
    sqlite.prepare("INSERT INTO channels (id, space_id, name, type, created_at) VALUES (?, ?, ?, 'text', ?)").run('ch-1', 'sp-1', 'general', ms('2026-12-01'));
    sqlite.prepare('INSERT INTO space_members (space_id, user_id, joined_at) VALUES (?, ?, ?)').run('sp-1', 'a', ms('2026-12-02'));
    sqlite.prepare('UPDATE user_activation_milestones SET first_space_join_at = ? WHERE user_id = ?').run(ms('2026-12-01') + 50, 'a');
    // Simulate a message stored after best-effort analytics write failed.
    sqlite.prepare("INSERT INTO messages (id, channel_id, user_id, type, created_at) VALUES ('m-1', 'ch-1', 'a', 'user', ?)").run(ms('2026-12-01') + 60000);

    backfillFoundersAndMilestones(sqlite);

    expect(sqlite.prepare('SELECT signed_up_at, first_space_join_at, first_message_at FROM user_activation_milestones WHERE user_id = ?').get('a')).toEqual({
      signed_up_at: ms('2026-12-01'),
      first_space_join_at: ms('2026-12-01') + 50,
      first_message_at: ms('2026-12-01') + 60000,
    });
  });
});
