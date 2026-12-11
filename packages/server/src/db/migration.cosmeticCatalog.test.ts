import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as schema from './schema.js';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));
const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as {
  entries: { idx: number; tag: string; when: number }[];
};

function upTo(dir: string, idx: number): string {
  const folder = path.join(dir, String(idx));
  const entries = journal.entries.filter(entry => entry.idx <= idx);
  fs.mkdirSync(path.join(folder, 'meta'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
  for (const entry of entries) {
    fs.copyFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), path.join(folder, `${entry.tag}.sql`));
  }
  return folder;
}

const addedTables = ['cosmetic_assets', 'cosmetic_collections', 'cosmetic_items'];

describe('cosmetic catalog migration', () => {
  it('applies 0038 -> 0039 -> 0040 on separate boots without changing any existing table or data', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backspace-cosmetic-catalog-'));
    const filename = path.join(dir, 'db.sqlite');
    let sqlite = new Database(filename);
    try {
      const upTo38 = upTo(dir, 38);
      const upTo39 = upTo(dir, 39);
      const upTo40 = upTo(dir, 40);
      const chain = journal.entries.filter(entry => entry.idx >= 38 && entry.idx <= 40);
      expect(chain.map(entry => entry.tag)).toEqual(['0038_contact_aliases', '0039_cosmetic_entitlements', '0040_cosmetic_catalog']);
      for (const [i, entry] of chain.slice(1).entries()) {
        expect(entry.when).toBeGreaterThan(chain[i]!.when);
      }
      sqlite.pragma('foreign_keys = ON');
      migrate(drizzle(sqlite), { migrationsFolder: upTo38 });
      sqlite.prepare('INSERT INTO users (id, username, password_hash, created_at, cosmetics) VALUES (?, ?, ?, ?, ?)').run('alice', 'alice', 'x', 1, '{"avatar":"spectral-crown"}');
      sqlite.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run('bob', 'bob', 'x', 1);
      sqlite.prepare('INSERT INTO contact_aliases VALUES (?, ?, ?)').run('alice', 'bob', 'Kai');
      sqlite.prepare('INSERT OR REPLACE INTO instance_settings (id, instance_name, updated_at) VALUES (1, ?, ?)').run('Catalog instance', 5);
      sqlite.close();
      sqlite = new Database(filename);
      sqlite.pragma('foreign_keys = ON');
      migrate(drizzle(sqlite), { migrationsFolder: upTo39 });
      sqlite.prepare('INSERT INTO cosmetic_entitlements (id, subject_id, item_key, source, granted_at) VALUES (?, ?, ?, ?, ?)').run('g1', 'alice', 'avatar:spectral-crown', 'legacy_equipped', 1);
      const schemaQuery = "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";
      const oldSchema = sqlite.prepare(schemaQuery).all() as { type: string; name: string; sql: string }[];
      const oldData = oldSchema.filter(row => row.type === 'table' && row.name !== '__drizzle_migrations').map(row => ({ name: row.name, rows: sqlite.prepare(`SELECT * FROM "${row.name}"`).all() }));
      sqlite.close();
      sqlite = new Database(filename);
      sqlite.pragma('foreign_keys = ON');
      const db = drizzle(sqlite, { schema });
      migrate(db, { migrationsFolder: upTo40 });
      expect(sqlite.prepare(`${schemaQuery.replace(' ORDER BY name', '')} AND tbl_name NOT IN (?, ?, ?) ORDER BY name`).all(...addedTables)).toEqual(oldSchema);
      for (const table of oldData) {
        expect(sqlite.prepare(`SELECT * FROM "${table.name}"`).all(), table.name).toEqual(table.rows);
      }
      expect(sqlite.prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1').get()).toEqual({ created_at: journal.entries.find(entry => entry.idx === 40)!.when });
      for (const table of addedTables) {
        expect(sqlite.prepare(`SELECT * FROM ${table}`).all()).toEqual([]);
      }
      const indexes = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cosmetic_items' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
      expect(indexes).toEqual(['collection', 'scope', 'slot_id'].map(suffix => ({ name: `cosmetic_items_${suffix}_idx` })));
      db.insert(schema.cosmeticCollections).values({ theme: 'nebula', title: 'Nebula', licenseKind: 'independent_pack', createdAt: 10, updatedAt: 10 }).run();
      const item = { key: 'avatar:nebula-crown', slot: 'avatar' as const, id: 'nebula-crown', collectionTheme: 'nebula', licenseKind: 'independent_pack' as const, createdAt: 10, updatedAt: 10 };
      db.insert(schema.cosmeticItems).values(item).run();
      expect(() => db.insert(schema.cosmeticItems).values({ ...item, key: 'avatar:duplicate' }).run()).toThrow(/UNIQUE/);
      // Both the journal and the guarded SQL are safe to replay.
      migrate(db, { migrationsFolder: upTo40 });
      sqlite.exec(fs.readFileSync(path.join(upTo40, '0040_cosmetic_catalog.sql'), 'utf8'));
      expect(db.select().from(schema.cosmeticItems).all()).toEqual([expect.objectContaining(item)]);
      expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    } finally {
      sqlite.close();
      fs.rmSync(dir, { recursive: true });
    }
  });

  it('creates the catalog on a clean install', () => {
    const sqlite = new Database(':memory:');
    try {
      migrate(drizzle(sqlite), { migrationsFolder });
      for (const table of addedTables) expect(sqlite.prepare(`SELECT * FROM ${table}`).all()).toEqual([]);
    } finally {
      sqlite.close();
    }
  });
});
