import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpaceSticker } from '@backspace/shared/src/stickers';
import { useStickerStore, populateStickerReady, startStickerSync } from './stickerStore';
import { useSpaceStore, type TaggedSpace } from './spaceStore';

vi.mock('../hooks/useWebSocket', () => ({ wsSend: vi.fn() }));
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }) },
}));

const list = vi.hoisted(() => vi.fn());
vi.mock('../utils/crossStoreResolvers', async importOriginal => ({
  ...await importOriginal<typeof import('../utils/crossStoreResolvers')>(),
  getApiForOrigin: () => ({ spaceStickers: { list } }),
}));

const space = { id: 'space', name: 'Space', _instanceOrigin: '' } as TaggedSpace;
const sticker: SpaceSticker = { id: 'sticker', spaceId: space.id, name: 'Happy', assetId: 'a'.repeat(64), token: `sticker:https://chat.test/api/stickers/assets/${'a'.repeat(64)}.webp`, createdAt: 1, createdBy: null };

beforeEach(() => {
  list.mockReset();
  useStickerStore.setState({ stickersBySpace: {}, statusBySpace: {} });
  useSpaceStore.setState({ spaces: [space] });
});
afterEach(() => {
  useSpaceStore.setState({ spaces: [] });
  useStickerStore.setState({ stickersBySpace: {}, statusBySpace: {} });
});

describe('sticker synchronization', () => {
  it('ignores a late REST response even after leaving and rejoining', async () => {
    let resolve!: (value: SpaceSticker[]) => void;
    list.mockReturnValueOnce(new Promise<SpaceSticker[]>(r => { resolve = r; })).mockResolvedValue([]);
    const stop = startStickerSync();
    try {
      useSpaceStore.setState({ spaces: [] });
      useSpaceStore.setState({ spaces: [space] });
      await Promise.resolve();
      resolve([sticker]);
      await Promise.resolve();
      expect(useStickerStore.getState().stickersBySpace).toEqual({ space: [] });
    } finally { stop(); }
  });

  it('replaces ready data for the origin while preserving other origins', () => {
    useStickerStore.setState({ stickersBySpace: { space: [sticker], removed: [sticker], other: [sticker] }, statusBySpace: { space: 'loading', removed: 'error', other: 'error' } });
    populateStickerReady(['space', 'removed'], [{ id: space.id, stickers: [] }, { id: 'new', stickers: [sticker] }]);
    expect(useStickerStore.getState().stickersBySpace).toEqual({ space: [], new: [sticker], other: [sticker] });
    expect(useStickerStore.getState().statusBySpace).toEqual({ other: 'error' });
  });
});

it('invalidates cached and pending stickers when a space changes origin', async () => {
  useStickerStore.getState().setStickers(space.id, [sticker]);
  let resolve!: (value: SpaceSticker[]) => void;
  list.mockReturnValueOnce(new Promise<SpaceSticker[]>(r => { resolve = r; })).mockResolvedValue([]);
  const stop = startStickerSync();
  try {
    const pending = useStickerStore.getState().load(space.id);
    useSpaceStore.setState({ spaces: [{ ...space, _instanceOrigin: 'https://peer.test' }] });
    expect(useStickerStore.getState().stickersBySpace[space.id]).toBeUndefined();
    await Promise.resolve();
    resolve([sticker]);
    await pending;
    expect(useStickerStore.getState().stickersBySpace[space.id]).toEqual([]);
  } finally { stop(); }
});

it('prefers event data over an in-flight load', async () => {
  let resolve!: (value: SpaceSticker[]) => void;
  list.mockReturnValueOnce(new Promise<SpaceSticker[]>(r => { resolve = r; }));
  const pending = useStickerStore.getState().load(space.id);
  useStickerStore.getState().setStickers(space.id, [sticker]);
  resolve([]);
  await pending;
  expect(useStickerStore.getState().stickersBySpace[space.id]).toEqual([sticker]);
  expect(useStickerStore.getState().statusBySpace).toEqual({});
});


it('tracks loading, failure and successful retry', async () => {
  list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
  const pending = useStickerStore.getState().load(space.id);
  expect(useStickerStore.getState().statusBySpace).toEqual({ space: 'loading' });
  await pending;
  expect(useStickerStore.getState().statusBySpace).toEqual({ space: 'error' });
  await useStickerStore.getState().load(space.id);
  expect(useStickerStore.getState().statusBySpace).toEqual({});
});

it('ignores a late failure after removal', async () => {
  let reject!: (error: Error) => void;
  list.mockReturnValueOnce(new Promise((_, r) => { reject = r; }));
  const stop = startStickerSync();
  try {
    expect(useStickerStore.getState().statusBySpace).toEqual({ space: 'loading' });
    useSpaceStore.setState({ spaces: [] });
    expect(useStickerStore.getState().statusBySpace).toEqual({});
    reject(new Error('offline'));
    await Promise.resolve();
    expect(useStickerStore.getState().statusBySpace).toEqual({});
  } finally { stop(); }
});
