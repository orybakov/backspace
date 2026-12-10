import { eq } from 'drizzle-orm';
import { encodeCosmetics, GAME_COLLECTION_MAX, isGameCollection, readCosmetics, type Activity } from '@backspace/shared';
import { getDb, schema } from '../db/index.js';
import { broadcastUserUpdated, relayProfileUpdate } from '../utils/profilePublish.js';
import { sanitizeUser } from '../utils/sanitize.js';

// Only remember names from eligible snapshots, never hidden activity. A name
// is attempted once per uninterrupted observed game session, even if it was
// already present or the collection was full. Manual removal thus wins.
const observed = new Map<string, Set<string>>();

export function forgetCollectedGameSession(userId: string): void {
  observed.delete(userId);
}

/** Called solely from the authenticated, validated local activity WS path. */
export function autoCollectPlayingGames(userId: string, status: string, activities: Activity[]): void {
  if (!['online', 'idle', 'dnd'].includes(status)) return;
  const db = getDb();
  let nextObserved: Set<string> | undefined;
  const updated = db.transaction(tx => {
    const row = tx.select().from(schema.users).where(eq(schema.users.id, userId)).get();
    if (!row || row.homeInstance || row.isDeleted || row.autoCollectGames !== 1 || row.showActivity !== 1 ||
        !['online', 'idle', 'dnd'].includes(row.status ?? '')) return;
    const titles = activities.filter(a => a.type === 'playing' && isGameCollection([a.name])).map(a => a.name);
    const previous = observed.get(userId) ?? new Set<string>();
    const current = new Set(titles.map(title => title.toLowerCase()));
    nextObserved = current;
    const cosmetics = readCosmetics(row.cosmetics) ?? {};
    const games = [...(cosmetics.games ?? [])];
    const existing = new Set(games.map(title => title.toLowerCase()));
    for (const title of titles) {
      const key = title.toLowerCase();
      if (games.length >= GAME_COLLECTION_MAX) break;
      if (previous.has(key) || existing.has(key)) continue;
      games.push(title);
      existing.add(key);
    }
    if (games.length === (cosmetics.games?.length ?? 0)) return;
    return tx.update(schema.users).set({
      cosmetics: encodeCosmetics({ ...cosmetics, games }),
      profileUpdatedAt: Math.max(Date.now(), (row.profileUpdatedAt ?? 0) + 1),
    }).where(eq(schema.users.id, userId)).returning().get();
  });
  if (nextObserved) {
    if (nextObserved.size) observed.set(userId, nextObserved);
    else observed.delete(userId);
  }
  if (updated) {
    const self = sanitizeUser(updated, true);
    broadcastUserUpdated(self);
    relayProfileUpdate(updated, self);
  }
}
