import { describe, it, expect, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { reconcileLegacyForkMigrations, restoreForkStash } from './forkMigrations.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = path.resolve(__dirname, '../../drizzle');

interface JournalEntry { idx: number; version: string; when: number; tag: string; breakpoints: boolean }
const journal = (JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as {
  version: string;
  dialect: string;
  entries: JournalEntry[];
});

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** The migration folder shipped by Backspace Custom up to 7a76fce: upstream 0000–0017 plus the custom 0018/0019. */
function legacyFolder(customCount: 1 | 2): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fork-legacy-'));
  temps.push(dir);
  fs.mkdirSync(path.join(dir, 'meta'));
  const base = journal.entries.filter((e) => e.idx <= 17);
  for (const e of base) fs.copyFileSync(path.join(MIGRATIONS, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  const custom = [
    { tag: '0018_profile_studio', when: 1791983519513, sql: 'ALTER TABLE `users` ADD `profile_style` text;' },
    { tag: '0019_neon_collectibles', when: 1796640513379, sql: 'ALTER TABLE `users` ADD `cosmetics` text;' },
  ].slice(0, customCount);
  for (const c of custom) fs.writeFileSync(path.join(dir, `${c.tag}.sql`), c.sql);
  const entries = [
    ...base,
    ...custom.map((c, i) => ({ idx: 18 + i, version: '6', when: c.when, tag: c.tag, breakpoints: true })),
  ];
  fs.writeFileSync(path.join(dir, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries }));
  return dir;
}

function insertUser(db: Database.Database, id: string): void {
  db.prepare('INSERT INTO users (id, username, password_hash, status, created_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'x', 'online', 1);
}

function upgrade(db: Database.Database): number {
  reconcileLegacyForkMigrations(db);
  migrate(drizzle(db), { migrationsFolder: MIGRATIONS });
  return restoreForkStash(db);
}

describe('legacy custom migrations', () => {
  it('replays upstream 0018–0031 on a database carrying the old custom 0018/0019 and keeps every cosmetic', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    migrate(drizzle(db), { migrationsFolder: legacyFolder(2) });
    insertUser(db, 'a');
    insertUser(db, 'b');
    insertUser(db, 'c');
    db.prepare('UPDATE users SET profile_style = ?, cosmetics = ? WHERE id = ?').run('{"s":1}', '{"frame":"x"}', 'a');
    db.prepare('UPDATE users SET cosmetics = ? WHERE id = ?').run('{"name":"y"}', 'b');

    expect(upgrade(db)).toBe(3);

    const applied = db.prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at').all() as { created_at: number }[];
    expect(applied.map((r) => Number(r.created_at))).toEqual(journal.entries.map((e) => e.when));
    const columns = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(expect.arrayContaining(['chosen_status', 'detached_home_instance', 'profile_style', 'cosmetics']));
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'personal_stickers'").get()).toBeTruthy();
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'space_stickers'").get()).toBeTruthy();
    expect(db.prepare('SELECT id, profile_style, cosmetics FROM users ORDER BY id').all()).toEqual([
      { id: 'a', profile_style: '{"s":1}', cosmetics: '{"frame":"x"}' },
      { id: 'b', profile_style: null, cosmetics: '{"name":"y"}' },
      { id: 'c', profile_style: null, cosmetics: null },
    ]);
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = '__fork_users_stash'").get()).toBeUndefined();

    // Later boots are no-ops.
    expect(reconcileLegacyForkMigrations(db)).toBe(false);
    expect(upgrade(db)).toBe(0);
  });

  it('handles a database that only had the first custom migration', () => {
    const db = new Database(':memory:');
    migrate(drizzle(db), { migrationsFolder: legacyFolder(1) });
    insertUser(db, 'a');
    db.prepare('UPDATE users SET profile_style = ? WHERE id = ?').run('{"s":2}', 'a');
    expect(upgrade(db)).toBe(1);
    expect(db.prepare('SELECT profile_style, cosmetics FROM users').get()).toEqual({ profile_style: '{"s":2}', cosmetics: null });
    expect(db.prepare('SELECT COUNT(*) AS n FROM __drizzle_migrations').get()).toEqual({ n: journal.entries.length });
  });

  it('restores a stash left behind by an interrupted upgrade', () => {
    const db = new Database(':memory:');
    migrate(drizzle(db), { migrationsFolder: legacyFolder(2) });
    insertUser(db, 'a');
    db.prepare('UPDATE users SET cosmetics = ? WHERE id = ?').run('{"frame":"z"}', 'a');
    reconcileLegacyForkMigrations(db);
    // Crash before migrate(): the next boot finds no legacy rows but a stash.
    expect(upgrade(db)).toBe(1);
    expect(db.prepare('SELECT cosmetics FROM users').get()).toEqual({ cosmetics: '{"frame":"z"}' });
  });

  it('leaves fresh installs alone', () => {
    const db = new Database(':memory:');
    expect(upgrade(db)).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS n FROM __drizzle_migrations').get()).toEqual({ n: journal.entries.length });
  });
});
