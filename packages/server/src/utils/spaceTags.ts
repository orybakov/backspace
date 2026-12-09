import { eq, like } from 'drizzle-orm';
import { encodeCosmetics, readCosmetics, readSpaceTag, type WornSpaceTag } from '@backspace/shared';
import { getDb, schema } from '../db/index.js';
import { isMember } from './permissions.js';
import { sanitizeUser } from './sanitize.js';
import { broadcastUserUpdated, relayProfileUpdate } from './profilePublish.js';

/**
 * The snapshot to store when a person asks to wear a space's tag: the space's
 * current tag, only if they are still a member.
 */
export function resolveWornTag(userId: string, spaceId: string): WornSpaceTag | null {
  const space = getDb().select({ serverTag: schema.spaces.serverTag }).from(schema.spaces).where(eq(schema.spaces.id, spaceId)).get();
  const tag = space ? readSpaceTag(space.serverTag) : null;
  if (tag && isMember(spaceId, userId)) return { spaceId, ...tag };
  return null;
}

function rewrite(userId: string | null, spaceId: string, next: WornSpaceTag | null): void {
  const db = getDb();
  // Ids are snowflakes, so the JSON fragment needs no escaping; the parsed check below is authoritative.
  const rows = db.select().from(schema.users).where(userId ? eq(schema.users.id, userId) : like(schema.users.cosmetics, `%"spaceId":"${spaceId}"%`)).all();
  for (const row of rows) {
    const cosmetics = readCosmetics(row.cosmetics);
    if (cosmetics?.tag?.spaceId !== spaceId || (row.homeInstance && !row.federationHomeOrphaned)) continue;
    const rest = { ...cosmetics };
    delete rest.tag;
    const encoded = encodeCosmetics(next ? { ...rest, tag: next } : rest);
    if (encoded === row.cosmetics) continue;
    const profileUpdatedAt = Math.max(Date.now(), (row.profileUpdatedAt ?? 0) + 1);
    db.update(schema.users).set({ cosmetics: encoded, profileUpdatedAt }).where(eq(schema.users.id, row.id)).run();
    const updated = { ...row, cosmetics: encoded, profileUpdatedAt };
    const sanitized = sanitizeUser(updated, true);
    broadcastUserUpdated(sanitized);
    relayProfileUpdate(updated, sanitized);
  }
}

/** After the owner edits or clears the tag, every local member wearing it gets the new snapshot, or loses it. */
export function refreshWornSpaceTags(spaceId: string, tag: ReturnType<typeof readSpaceTag>): void {
  rewrite(null, spaceId, tag ? { spaceId, ...tag } : null);
}

/** A person who left, was removed or banned stops wearing that space's tag. */
export function dropWornSpaceTag(userId: string, spaceId: string): void {
  rewrite(userId, spaceId, null);
}
