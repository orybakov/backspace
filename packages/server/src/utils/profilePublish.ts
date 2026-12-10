import type { FederationProfileUpdatePayload, User } from '@backspace/shared';
import { schema } from '../db/index.js';
import { connectionManager } from '../ws/handler.js';
import { collectProfileBroadcastTargetIds } from './userDeletion.js';
import { queueOutboxEvent, isFederationRelayEnabled, appendMutationLog } from './federationOutbox.js';
import { getOurOrigin } from './federationAuth.js';

type UserRow = typeof schema.users.$inferSelect;

/** Sends `user_updated` to everyone who can see this person, including their own other sessions. */
export function broadcastUserUpdated(sanitized: User): void {
  const event = { type: 'user_updated' as const, user: sanitized };
  const publicUser = { ...sanitized };
  delete publicUser.showActivity;
  delete publicUser.autoCollectGames;
  delete publicUser.federationHomeOrphaned;
  delete publicUser.detachedHomeInstance;
  const publicEvent = { ...event, user: publicUser };
  for (const uid of collectProfileBroadcastTargetIds(sanitized.id)) {
    if (uid !== sanitized.id) connectionManager.sendToUser(uid, publicEvent);
  }
  connectionManager.sendToUser(sanitized.id, event);
}

/** Queues a `profile_update` for peers. Only local (home) users are relayed. */
export function relayProfileUpdate(row: UserRow, sanitized: User): void {
  if (row.homeInstance || !isFederationRelayEnabled()) return;
  const origin = getOurOrigin();
  const absolute = (file: string | null) => file && !file.startsWith('http') ? `${origin}/api/uploads/${file}` : file;
  const profileUpdate: FederationProfileUpdatePayload = {
    homeUserId: row.id,
    homeInstance: origin,
    profileUpdatedAt: row.profileUpdatedAt ?? Date.now(),
    username: row.username,
    displayName: row.displayName,
    avatar: absolute(row.avatar),
    banner: absolute(row.banner),
    accentColor: row.accentColor,
    avatarColor: row.avatarColor,
    bio: row.bio,
    profileStyle: sanitized.profileStyle ?? null,
    cosmetics: sanitized.cosmetics ?? null,
  };
  const payload = JSON.stringify({ profileUpdate });
  appendMutationLog(row.id, row.id, 'profile_update', payload, 'profile');
  // Queue `profile:<id>`: a newer edit replaces a queued one; broadcast to active and unreachable peers.
  queueOutboxEvent(row.id, row.id, 'profile_update', payload, undefined, 'profile');
}
