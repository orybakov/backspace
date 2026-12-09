const FRESH_MS = 2500;
const joinedAt = new Map<string, number>();

/** Called for a live "joined" event only; snapshots and reconnects never mark anyone. */
export function markVoiceJoin(channelId: string, userId: string, now = Date.now()): void {
  for (const [key, at] of joinedAt) if (now - at >= FRESH_MS) joinedAt.delete(key);
  joinedAt.set(`${channelId}:${userId}`, now);
}

export function forgetVoiceJoin(channelId: string, userId: string): void {
  joinedAt.delete(`${channelId}:${userId}`);
}

export function justJoined(channelId: string, userId: string, now = Date.now()): boolean {
  const at = joinedAt.get(`${channelId}:${userId}`);
  return at !== undefined && now - at < FRESH_MS;
}
