import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { backfillFoundersAndMilestones } from '../utils/foundersAnalytics.js';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));
const tag = '0041_founders_beta';

describe('Founders Beta migration', () => {
  it('upgrades a populated 0040 DB, backfills metadata and stable numbered badges, and is idempotent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backspace-founders-beta-'));
    const legacy = path.join(dir, 'legacy');
    const filename = path.join(dir, 'db.sqlite');
    let db = new Database(filename);
    const signup = Date.UTC(2026, 11, 1);
    try {
      db.pragma('foreign_keys = ON');
      fs.mkdirSync(path.join(legacy, 'meta'), { recursive: true });
      const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as {
        version: string;
        dialect: string;
        entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[];
      };
      const index = journal.entries.findIndex(entry => entry.tag === tag);
      expect(journal.entries[index - 1]?.tag).toBe('0040_cosmetic_catalog');
      expect(journal.entries[index]).toEqual({ idx: 41, version: '6', when: 1796998000000, tag, breakpoints: true });
      const entries = journal.entries.slice(0, index);
      fs.writeFileSync(path.join(legacy, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
      for (const entry of entries) {
        fs.copyFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), path.join(legacy, `${entry.tag}.sql`));
      }
      migrate(drizzle(db), { migrationsFolder: legacy });
      const user = db.prepare('INSERT INTO users (id, username, password_hash, created_at, is_deleted, home_instance, home_user_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
      // Insert in reverse order: tie-breaking must use id, not physical row order.
      const ids = Array.from({ length: 102 }, (_, i) => `local-${String(i).padStart(3, '0')}`);
      for (const id of [...ids].reverse()) user.run(id, id, 'x', id === 'local-101' ? signup - 1 : signup, 0, null, null);
      user.run('deleted', 'deleted', 'x', signup - 100, 1, null, null);
      user.run('remote', 'remote', 'x', signup - 200, 0, 'https://remote.example', 'remote-id');
      const founderOrder = ['local-101', ...ids.slice(0, 101)];
      const alice = ids[0];
      db.prepare("UPDATE users SET cosmetics = ?, avatar = ?, banner = ? WHERE id = ?")
        .run('{"frame":"observatory"}', 'alice.png', 'banner.png', alice);
      db.prepare("INSERT INTO invite_links (id, token, name, created_by, created_at) VALUES ('invite', 'secret', 'beta', ?, ?)").run(alice, signup);
      db.prepare("INSERT INTO invite_redemptions (id, invite_id, user_id, registrant_username, redeemed_at) VALUES ('redemption', 'invite', ?, ?, ?)")
        .run(alice, alice, signup + 1);
      db.prepare("INSERT INTO spaces (id, name, owner_id, created_at) VALUES ('space', 'Space', ?, ?)").run(alice, signup);
      db.prepare("INSERT INTO space_members (space_id, user_id, joined_at) VALUES ('space', ?, ?)").run(alice, signup + 2);
      db.prepare("INSERT INTO channels (id, space_id, name, type, created_at) VALUES ('channel', 'space', 'chat', 'text', ?)").run(signup);
      const message = db.prepare("INSERT INTO messages (id, channel_id, user_id, content, type, created_at) VALUES (?, 'channel', ?, ?, ?, ?)");
      message.run('later', alice, 'private content', 'user', signup + 20);
      message.run('system', alice, 'system content', 'system', signup + 3);
      message.run('first', alice, 'private content', 'user', signup + 4);
      db.prepare("INSERT INTO cosmetic_entitlements (id, subject_type, subject_id, item_key, source, granted_at) VALUES ('grant', 'user', ?, 'frame:observatory', 'free_claim', ?)")
        .run(alice, signup + 5);
      const profile = db.prepare('SELECT cosmetics, avatar, banner, password_hash, created_at FROM users WHERE id = ?').get(alice);
      expect(db.prepare('PRAGMA table_info(users)').all()).not.toContainEqual(expect.objectContaining({ name: 'founder_number' }));

      migrate(drizzle(db), { migrationsFolder });
      expect(db.prepare('SELECT founder_number FROM users WHERE founder_number IS NOT NULL').all()).toEqual([]);
      expect(db.prepare('SELECT * FROM user_daily_activity').all()).toEqual([]);
      expect(db.prepare('SELECT * FROM user_activation_milestones').all()).toEqual([]);
      backfillFoundersAndMilestones(db);
      const founders = db.prepare('SELECT id, founder_number FROM users WHERE founder_number IS NOT NULL ORDER BY founder_number').all();
      expect(founders).toEqual(founderOrder.slice(0, 100).map((id, i) => ({ id, founder_number: i + 1 })));
      expect(db.prepare('SELECT * FROM user_daily_activity').all()).toEqual([]);
      expect(db.prepare('SELECT cosmetics, avatar, banner, password_hash, created_at FROM users WHERE id = ?').get(alice)).toEqual(profile);
      expect(db.prepare('SELECT * FROM user_activation_milestones WHERE user_id = ?').get(alice)).toEqual({
        user_id: alice,
        signed_up_at: signup,
        invite_redeemed_at: signup + 1,
        first_space_join_at: signup + 2,
        first_message_at: signup + 4,
        first_voice_at: null,
        first_shop_claim_at: signup + 5,
      });
      expect(db.prepare('SELECT * FROM user_activation_milestones WHERE user_id = ?').get(ids[100])).toEqual({
        user_id: ids[100], signed_up_at: signup, invite_redeemed_at: null, first_space_join_at: null,
        first_message_at: null, first_voice_at: null, first_shop_claim_at: null,
      });
      expect(db.prepare("SELECT user_id FROM user_activation_milestones WHERE user_id IN ('remote', 'deleted')").all()).toEqual([]);
      expect(() => db.prepare('UPDATE users SET founder_number = 1 WHERE id = ?').run(ids[100])).toThrow(/UNIQUE/);
      expect(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'idx_users_founder_number'").get()).toEqual({
        sql: expect.stringMatching(/WHERE founder_number IS NOT NULL/i),
      });

      // A tombstone must continue to occupy its numbered slot on subsequent boots.
      db.prepare('UPDATE users SET is_deleted = 1 WHERE id = ?').run(ids[98]);
      const milestones = db.prepare('SELECT * FROM user_activation_milestones WHERE user_id = ?').get(alice);
      db.close();
      db = new Database(filename);
      db.pragma('foreign_keys = ON');
      migrate(drizzle(db), { migrationsFolder });
      backfillFoundersAndMilestones(db);
      expect(db.prepare('SELECT id, founder_number FROM users WHERE founder_number IS NOT NULL ORDER BY founder_number').all()).toEqual(founders);
      expect(db.prepare('SELECT * FROM user_activation_milestones WHERE user_id = ?').get(alice)).toEqual(milestones);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true });
    }
  });

  it('enforces the activity and milestone keys, defaults and cascading foreign keys', () => {
    const db = new Database(':memory:');
    try {
      db.pragma('foreign_keys = ON');
      migrate(drizzle(db), { migrationsFolder });
      db.prepare("INSERT INTO users (id, username, password_hash, created_at) VALUES ('local', 'local', 'x', 1)").run();
      const daily = db.prepare('INSERT INTO user_daily_activity (user_id, day) VALUES (?, ?)');
      daily.run('local', '2026-12-01');
      daily.run('local', '2026-12-02');
      expect(db.prepare("SELECT sent_message, joined_voice, shop_action FROM user_daily_activity WHERE day = '2026-12-01'").get())
        .toEqual({ sent_message: 0, joined_voice: 0, shop_action: 0 });
      expect(() => daily.run('local', '2026-12-01')).toThrow(/UNIQUE/);
      expect(() => daily.run('missing', '2026-12-01')).toThrow(/FOREIGN KEY/);
      const milestone = db.prepare('INSERT INTO user_activation_milestones (user_id, signed_up_at) VALUES (?, ?)');
      milestone.run('local', 1);
      expect(() => milestone.run('local', 2)).toThrow(/UNIQUE/);
      expect(() => milestone.run('missing', 1)).toThrow(/FOREIGN KEY/);
      expect(() => milestone.run('local', null)).toThrow(/NOT NULL/);
      db.prepare("DELETE FROM users WHERE id = 'local'").run();
      expect(db.prepare('SELECT * FROM user_daily_activity').all()).toEqual([]);
      expect(db.prepare('SELECT * FROM user_activation_milestones').all()).toEqual([]);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    } finally {
      db.close();
    }
  });
});
