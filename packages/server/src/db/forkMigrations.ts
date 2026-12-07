import type Database from 'better-sqlite3';

/**
 * Backspace Custom shipped two migrations on top of upstream 1.5.2 as 0018 and
 * 0019 (users.profile_style, users.cosmetics). Upstream later took the numbers
 * 0018–0031 with *older* journal timestamps, and drizzle only applies
 * migrations newer than the latest applied one, so a database that carries the
 * old custom rows would silently skip every upstream migration.
 *
 * The custom migrations now live after upstream as 0032/0033. Before migrating,
 * a database that still carries the old rows has those rows removed and the two
 * columns moved into a stash table, so the migrator replays upstream 0018–0031
 * and then re-adds the columns through 0032/0033. After migrating, the stashed
 * values are written back. Both steps are idempotent and safe to re-run after a
 * crash: the stash survives until it has been restored.
 */
const LEGACY_FORK_MIGRATIONS = [
  { createdAt: 1791983519513, column: 'profile_style' },
  { createdAt: 1796640513379, column: 'cosmetics' },
] as const;

const STASH = '__fork_users_stash';
const STASHABLE = new Set<string>(LEGACY_FORK_MIGRATIONS.map((m) => m.column));

function tableExists(db: Database.Database, name: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

function userColumns(db: Database.Database): Set<string> {
  const rows = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  return new Set(rows.map((r) => r.name));
}

export function reconcileLegacyForkMigrations(db: Database.Database): boolean {
  if (!tableExists(db, '__drizzle_migrations') || !tableExists(db, 'users')) return false;
  const applied = new Set(
    (db.prepare('SELECT created_at FROM __drizzle_migrations').all() as { created_at: number | string }[]).map((r) =>
      Number(r.created_at),
    ),
  );
  const legacy = LEGACY_FORK_MIGRATIONS.filter((m) => applied.has(m.createdAt));
  if (legacy.length === 0) return false;

  db.transaction(() => {
    db.exec(
      `CREATE TABLE IF NOT EXISTS ${STASH} (user_id TEXT NOT NULL, column_name TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user_id, column_name))`,
    );
    const columns = userColumns(db);
    for (const { createdAt, column } of legacy) {
      if (columns.has(column)) {
        db.prepare(
          `INSERT OR REPLACE INTO ${STASH} (user_id, column_name, value) SELECT id, ?, ${column} FROM users WHERE ${column} IS NOT NULL`,
        ).run(column);
        db.exec(`ALTER TABLE users DROP COLUMN ${column}`);
      }
      db.prepare('DELETE FROM __drizzle_migrations WHERE created_at = ?').run(createdAt);
    }
  })();
  console.log(`[db] moved legacy custom migrations (${legacy.map((m) => m.column).join(', ')}) after upstream history`);
  return true;
}

export function restoreForkStash(db: Database.Database): number {
  if (!tableExists(db, STASH)) return 0;
  const columns = userColumns(db);
  let restored = 0;
  db.transaction(() => {
    const rows = db.prepare(`SELECT user_id, column_name, value FROM ${STASH}`).all() as {
      user_id: string;
      column_name: string;
      value: string;
    }[];
    for (const row of rows) {
      if (!STASHABLE.has(row.column_name) || !columns.has(row.column_name)) {
        throw new Error(`[db] cannot restore stashed users.${row.column_name}: column missing after migration`);
      }
      restored += db.prepare(`UPDATE users SET ${row.column_name} = ? WHERE id = ?`).run(row.value, row.user_id).changes;
    }
    db.exec(`DROP TABLE ${STASH}`);
  })();
  return restored;
}
