/** Built-in voice soundboard. Files live at `/sounds/board_<id>.ogg`. */
export const SOUNDBOARD = ['tada', 'drum', 'applause', 'airhorn', 'sad', 'ding', 'whoosh', 'boing'] as const;
export type BoardSound = typeof SOUNDBOARD[number];

/** One sound per person every few seconds, enforced on the sender and on every receiver. */
export const SOUNDBOARD_COOLDOWN_MS = 3000;
/** Receivers accept a little early: arrival times jitter, the sender's own timer is exact. */
const RECEIVE_TOLERANCE_MS = 250;
const MUTE_KEY = 'backspace.soundboardMuted';

export function isBoardSound(value: unknown): value is BoardSound {
  return typeof value === 'string' && (SOUNDBOARD as readonly string[]).includes(value);
}

let mutedPref: boolean | null = null;

/** Whether this listener turned other people's sounds off. Kept in memory; storage only persists it. */
export function soundboardMuted(): boolean {
  if (mutedPref === null) {
    try { mutedPref = localStorage.getItem(MUTE_KEY) === '1'; } catch { mutedPref = false; }
  }
  return mutedPref;
}

export function setSoundboardMuted(muted: boolean): void {
  mutedPref = muted;
  try { if (muted) localStorage.setItem(MUTE_KEY, '1'); else localStorage.removeItem(MUTE_KEY); } catch { /* storage blocked */ }
}

export function encodeSoundboard(sound: BoardSound): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify({ type: 'soundboard', sound }));
}

const lastHeard = new Map<string, number>();

/** Whether a sound from this sender should play now; also records it. */
export function acceptSoundboard(sender: string, now = Date.now(), tolerance = RECEIVE_TOLERANCE_MS): boolean {
  const last = lastHeard.get(sender) ?? -Infinity;
  if (now - last < SOUNDBOARD_COOLDOWN_MS - tolerance) return false;
  lastHeard.set(sender, now);
  if (lastHeard.size > 64) {
    for (const [key, at] of lastHeard) if (now - at >= SOUNDBOARD_COOLDOWN_MS) lastHeard.delete(key);
  }
  return true;
}

/** Plays a sound unless this listener is deafened (by themself or the space) or, for other people's sounds, muted them. */
export function playBoardSound(sound: BoardSound, { remote }: { remote: boolean }): void {
  if (remote && soundboardMuted()) return;
  // Loaded lazily: the audio stack needs AudioWorklet, which plain test environments lack.
  void Promise.all([
    import('../stores/voiceStore'), import('../stores/spaceStore'), import('./sfx'), import('../audio/AudioManager'),
  ]).then(([{ useVoiceStore }, { useSpaceStore, getChannelOrigin, getMyUserIdForOrigin }, { getSfxVolume }, { AudioManager }]) => {
    const voice = useVoiceStore.getState();
    const channelId = voice.currentVoiceChannelId;
    const spaceId = channelId ? useSpaceStore.getState().channelToSpaceMap.get(channelId) : null;
    const myId = channelId ? getMyUserIdForOrigin(getChannelOrigin(channelId)) : undefined;
    const spaceDeafened = !!(spaceId && myId && voice.spaceDeafenedUserIds.has(`${spaceId}:${myId}`));
    if (voice.isDeafened || spaceDeafened) return;
    AudioManager.getInstance().playSound(`board_${sound}`, { volume: getSfxVolume() });
  }).catch(() => { /* audio unavailable */ });
}

/** Plays locally and sends to everyone in the room. Returns false while cooling down or not connected. */
export async function sendSoundboard(sound: BoardSound): Promise<boolean> {
  const { getActiveRoom } = await import('../hooks/useLiveKit');
  const room = getActiveRoom();
  if (!room || !acceptSoundboard('self', Date.now(), 0)) return false;
  playBoardSound(sound, { remote: false });
  await room.localParticipant.publishData(encodeSoundboard(sound), { reliable: true }).catch(() => {});
  return true;
}
