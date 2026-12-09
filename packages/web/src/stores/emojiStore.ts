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
export const useEmojiStore = create<EmojiState>((set, get) => ({
  emojisBySpace: {},
  setEmojis: (spaceId, emojis) => set(s => ({ emojisBySpace: { ...s.emojisBySpace, [spaceId]: emojis } })),
  load: async (spaceId) => {
    const before = get().emojisBySpace[spaceId];
    const emojis = await spaceEmojiApi(spaceId).list(spaceId);
    if (get().emojisBySpace[spaceId] === before) get().setEmojis(spaceId, emojis);
  },
}));

export function selectAllSpaceEmojis(state: EmojiState, spaces = useSpaceStore.getState().spaces) {
  return spaces.flatMap(space => (state.emojisBySpace[space.id] ?? []).map(emoji => ({ ...emoji, spaceName: space.name, spaceIcon: space.icon })));
}

export function startEmojiSync(): () => void {
  for (const space of useSpaceStore.getState().spaces) void useEmojiStore.getState().load(space.id).catch(() => undefined);
  return useSpaceStore.subscribe((state, previous) => {
  if (state.spaces === previous.spaces && state.currentSpaceId === previous.currentSpaceId) return;
  for (const space of state.spaces) {
    if (!previous.spaces.some(s => s.id === space.id && s._instanceOrigin === space._instanceOrigin) || state.currentSpaceId === space.id && previous.currentSpaceId !== space.id) {
      void useEmojiStore.getState().load(space.id).catch(() => undefined);
    }
  }
  const removed = previous.spaces.filter(s => !state.spaces.some(sp => sp.id === s.id));
  if (removed.length) useEmojiStore.setState(s => ({ emojisBySpace: Object.fromEntries(Object.entries(s.emojisBySpace).filter(([id]) => !removed.some(sp => sp.id === id))) }));
  });
}
