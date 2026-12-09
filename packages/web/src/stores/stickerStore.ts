import { create } from 'zustand';
import type { SpaceSticker } from '@backspace/shared/src/stickers';
import { useSpaceStore } from './spaceStore';
import { getApiForOrigin } from '../utils/crossStoreResolvers';

export function spaceStickerApi(spaceId: string) {
  return getApiForOrigin(useSpaceStore.getState().spaces.find(s => s.id === spaceId)?._instanceOrigin ?? '').spaceStickers;
}

interface StickerState {
  stickersBySpace: Record<string, SpaceSticker[]>;
  statusBySpace: Record<string, 'loading' | 'error'>;
  setStickers: (spaceId: string, stickers: SpaceSticker[]) => void;
  load: (spaceId: string) => Promise<void>;
}
const generations = new Map<string, number>();
function invalidate(id: string) {
  const generation = (generations.get(id) ?? 0) + 1;
  generations.set(id, generation);
  return generation;
}
export const useStickerStore = create<StickerState>((set, get) => ({
  stickersBySpace: {},
  statusBySpace: {},
  setStickers: (spaceId, stickers) => {
    invalidate(spaceId);
    set(s => {
      const statusBySpace = { ...s.statusBySpace };
      delete statusBySpace[spaceId];
      return { stickersBySpace: { ...s.stickersBySpace, [spaceId]: stickers }, statusBySpace };
    });
  },
  load: async (spaceId) => {
    const origin = useSpaceStore.getState().spaces.find(s => s.id === spaceId)?._instanceOrigin;
    const generation = invalidate(spaceId);
    const isCurrent = () => generations.get(spaceId) === generation && useSpaceStore.getState().spaces.some(s => s.id === spaceId && s._instanceOrigin === origin);
    set(s => ({ statusBySpace: { ...s.statusBySpace, [spaceId]: 'loading' } }));
    try {
      const stickers = await spaceStickerApi(spaceId).list(spaceId);
      if (isCurrent()) get().setStickers(spaceId, stickers);
    } catch (error) {
      if (isCurrent()) set(s => ({ statusBySpace: { ...s.statusBySpace, [spaceId]: 'error' } }));
      console.warn('Failed to load space stickers', spaceId, error);
    }
  },
}));

export function populateStickerReady(previousIds: string[], spaces: { id: string; stickers?: SpaceSticker[] }[]) {
  const next = { ...useStickerStore.getState().stickersBySpace };
  const statusBySpace = { ...useStickerStore.getState().statusBySpace };
  for (const id of previousIds) { invalidate(id); delete next[id]; delete statusBySpace[id]; }
  for (const space of spaces) {
    invalidate(space.id);
    delete statusBySpace[space.id];
    if (space.stickers !== undefined) next[space.id] = space.stickers;
  }
  useStickerStore.setState({ stickersBySpace: next, statusBySpace });
}

export function startStickerSync(): () => void {
  const loadMissing = () => {
    for (const space of useSpaceStore.getState().spaces) {
      if (useStickerStore.getState().stickersBySpace[space.id] === undefined) void useStickerStore.getState().load(space.id);
    }
  };
  loadMissing();
  return useSpaceStore.subscribe((state, previous) => {
    if (state.spaces === previous.spaces && state.currentSpaceId === previous.currentSpaceId) return;
    const removed = previous.spaces.filter(s => !state.spaces.some(sp => sp.id === s.id && sp._instanceOrigin === s._instanceOrigin));
    if (removed.length) {
      for (const space of removed) invalidate(space.id);
      useStickerStore.setState(s => ({ stickersBySpace: Object.fromEntries(Object.entries(s.stickersBySpace).filter(([id]) => !removed.some(sp => sp.id === id))), statusBySpace: Object.fromEntries(Object.entries(s.statusBySpace).filter(([id]) => !removed.some(sp => sp.id === id))) }));
    }
    loadMissing();
  });
}
