import { useEffect, useMemo, useState } from 'react';
import type { EmojiMartData } from '@emoji-mart/data';
import { parseCustomEmojiTokens } from '@backspace/shared/src/emojis';
import { useEmojiStore } from '../../../stores/emojiStore';
import { useSpaceStore } from '../../../stores/spaceStore';
import { loadEmojiData } from '../../../utils/emojiData';

export interface PickerItem {
  key: string;
  kind: 'native' | 'custom';
  value: string;
  name: string;
  keywords: string[];
  spaceName?: string;
  url?: string;
}

export interface EmojiSection {
  id: string;
  kind: 'space' | 'category';
  title: string;
  iconUrl?: string;
  items: PickerItem[];
}

export function useEmojiSections(): EmojiSection[] {
  const spaces = useSpaceStore(s => s.spaces);
  const bySpace = useEmojiStore(s => s.emojisBySpace);
  const [data, setData] = useState<EmojiMartData | null>(null);
  useEffect(() => {
    let active = true;
    loadEmojiData().then(value => { if (active) setData(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return useMemo(() => {
    const custom = spaces.flatMap((space): EmojiSection[] => {
      const items = (bySpace[space.id] ?? []).flatMap((emoji): PickerItem[] => {
        const part = parseCustomEmojiTokens(emoji.token)[0];
        if (part?.type !== 'emoji') return [];
        return [{ key: `space_${space.id}_${emoji.id}`, kind: 'custom', value: emoji.token, name: emoji.name, keywords: [emoji.name], spaceName: space.name, url: part.url }];
      });
      return items.length ? [{ id: `space_${space.id}`, kind: 'space', title: space.name, iconUrl: space.icon || undefined, items }] : [];
    });
    const categories = (data?.categories ?? []).filter(category => category.id !== 'frequent').map((category): EmojiSection => ({
      id: category.id, kind: 'category', title: category.id,
      items: category.emojis.flatMap((id): PickerItem[] => {
        const emoji = data?.emojis[id];
        const value = emoji?.skins[0]?.native;
        return emoji && value ? [{ key: id, kind: 'native', value, name: id, keywords: [emoji.name, ...emoji.keywords] }] : [];
      }),
    }));
    return [...custom, ...categories];
  }, [spaces, bySpace, data]);
}

export function searchItems(sections: EmojiSection[], query: string): PickerItem[] {
  const term = query.trim().toLowerCase();
  return [...sections.filter(s => s.kind === 'space'), ...sections.filter(s => s.kind === 'category')]
    .flatMap(s => s.items).filter(item => [item.name, ...item.keywords].some(word => word.toLowerCase().includes(term))).slice(0, 200);
}
