import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpaceEmoji } from '@backspace/shared/src/emojis';
import { useEmojiStore, populateEmojiReady, startEmojiSync } from './emojiStore';
import { useSpaceStore, type TaggedSpace } from './spaceStore';

vi.mock('../hooks/useWebSocket', () => ({ wsSend: vi.fn() }));
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }) },
}));

const list = vi.hoisted(() => vi.fn());
vi.mock('../utils/crossStoreResolvers', async importOriginal => ({
  ...await importOriginal<typeof import('../utils/crossStoreResolvers')>(),
  getApiForOrigin: () => ({ spaceEmojis: { list } }),
}));

const space = { id: 'space', name: 'Space', _instanceOrigin: '' } as TaggedSpace;
const emoji: SpaceEmoji = { id: 'emoji', spaceId: space.id, name: 'Happy', assetId: 'a'.repeat(64), token: `<:Happy:https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp>`, createdAt: 1, createdBy: null };

beforeEach(() => {
  list.mockReset();
  useEmojiStore.setState({ emojisBySpace: {} });
  useSpaceStore.setState({ spaces: [space] });
});
afterEach(() => {
  useSpaceStore.setState({ spaces: [] });
  useEmojiStore.setState({ emojisBySpace: {} });
});

describe('emoji synchronization', () => {
  it('ignores a late REST response even after leaving and rejoining', async () => {
    let resolve!: (value: SpaceEmoji[]) => void;
    list.mockReturnValueOnce(new Promise<SpaceEmoji[]>(r => { resolve = r; })).mockResolvedValue([]);
    const stop = startEmojiSync();
    try {
      useSpaceStore.setState({ spaces: [] });
      useSpaceStore.setState({ spaces: [space] });
      await Promise.resolve();
      resolve([emoji]);
      await Promise.resolve();
      expect(useEmojiStore.getState().emojisBySpace).toEqual({ space: [] });
    } finally { stop(); }
  });

  it('replaces ready data for the origin while preserving other origins', () => {
    useEmojiStore.setState({ emojisBySpace: { space: [emoji], removed: [emoji], other: [emoji] } });
    populateEmojiReady(['space', 'removed'], [{ id: space.id, emojis: [] }, { id: 'new', emojis: [emoji] }]);
    expect(useEmojiStore.getState().emojisBySpace).toEqual({ space: [], new: [emoji], other: [emoji] });
  });
});

it('invalidates cached and pending emojis when a space changes origin', async () => {
  useEmojiStore.getState().setEmojis(space.id, [emoji]);
  let resolve!: (value: SpaceEmoji[]) => void;
  list.mockReturnValueOnce(new Promise<SpaceEmoji[]>(r => { resolve = r; })).mockResolvedValue([]);
  const stop = startEmojiSync();
  try {
    const pending = useEmojiStore.getState().load(space.id);
    useSpaceStore.setState({ spaces: [{ ...space, _instanceOrigin: 'https://peer.test' }] });
    expect(useEmojiStore.getState().emojisBySpace[space.id]).toBeUndefined();
    await Promise.resolve();
    resolve([emoji]);
    await pending;
    expect(useEmojiStore.getState().emojisBySpace[space.id]).toEqual([]);
  } finally { stop(); }
});
