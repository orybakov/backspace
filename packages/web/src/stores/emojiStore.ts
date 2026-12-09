import { create } from 'zustand';
import type { SpaceEmoji } from '@backspace/shared/src/emojis';
import { useSpaceStore } from './spaceStore';
import { getApiForOrigin } from '../utils/crossStoreResolvers';

export function spaceEmojiApi(spaceId: string) {
  return getApiForOrigin(useSpaceStore.getState().spaces.find(s => s.id === spaceId)?._instanceOrigin ?? '').spaceEmojis;
}

interface EmojiState {
  emojisBySpace: Record<string, SpaceEmoji[]>;
  setEmojis: (spaceId: string, emojis: SpaceEmoji[]) => void;
  load: (spaceId: string) => Promise<void>;
}
const generations = new Map<string, number>();
function invalidate(id: string) {
  const generation = (generations.get(id) ?? 0) + 1;
  generations.set(id, generation);
  return generation;
}
export const useEmojiStore = create<EmojiState>((set, get) => ({
  emojisBySpace: {},
  setEmojis: (spaceId, emojis) => {
    invalidate(spaceId);
    set(s => ({ emojisBySpace: { ...s.emojisBySpace, [spaceId]: emojis } }));
  },
  load: async (spaceId) => {
    const origin = useSpaceStore.getState().spaces.find(s => s.id === spaceId)?._instanceOrigin;
    const generation = invalidate(spaceId);
    try {
      const emojis = await spaceEmojiApi(spaceId).list(spaceId);
      if (generations.get(spaceId) === generation && useSpaceStore.getState().spaces.some(s => s.id === spaceId && s._instanceOrigin === origin)) get().setEmojis(spaceId, emojis);
    } catch (error) {
      console.warn('Failed to load space emojis', spaceId, error);
    }
  },
}));

export function populateEmojiReady(previousIds: string[], spaces: { id: string; emojis?: SpaceEmoji[] }[]) {
  const next = { ...useEmojiStore.getState().emojisBySpace };
  for (const id of previousIds) { invalidate(id); delete next[id]; }
  for (const space of spaces) {
    invalidate(space.id);
    if (space.emojis !== undefined) next[space.id] = space.emojis;
  }
  useEmojiStore.setState({ emojisBySpace: next });
}

export function selectAllSpaceEmojis(state: EmojiState, spaces = useSpaceStore.getState().spaces) {
  return spaces.flatMap(space => (state.emojisBySpace[space.id] ?? []).map(emoji => ({ ...emoji, spaceName: space.name, spaceIcon: space.icon })));
}

export function startEmojiSync(): () => void {
  const loadMissing = () => {
    for (const space of useSpaceStore.getState().spaces) {
      if (useEmojiStore.getState().emojisBySpace[space.id] === undefined) void useEmojiStore.getState().load(space.id);
    }
  };
  loadMissing();
  return useSpaceStore.subscribe((state, previous) => {
    if (state.spaces === previous.spaces && state.currentSpaceId === previous.currentSpaceId) return;
    const removed = previous.spaces.filter(s => !state.spaces.some(sp => sp.id === s.id && sp._instanceOrigin === s._instanceOrigin));
    if (removed.length) {
      for (const space of removed) invalidate(space.id);
      useEmojiStore.setState(s => ({ emojisBySpace: Object.fromEntries(Object.entries(s.emojisBySpace).filter(([id]) => !removed.some(sp => sp.id === id))) }));
    }
    loadMissing();
  });
}
