import { useEffect, useMemo, useState } from 'react';
import type { EmojiMartData } from '@emoji-mart/data';
import { parseCustomEmojiTokens } from '@backspace/shared/src/emojis';
import { useEmojiStore } from '../../../stores/emojiStore';
import { getApiForOrigin, useSpaceStore } from '../../../stores/spaceStore';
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

/**
 * The letters 🇦–🇿 (regional indicators). emoji-mart's data has none; Discord
 * lists them at the end of the symbols. Each is followed by a zero-width space
 * so two picked letters do not join into a flag.
 */
const REGIONAL_INDICATORS: PickerItem[] = Array.from({ length: 26 }, (_, i) => {
  const letter = String.fromCharCode(97 + i);
  return {
    key: `regional_indicator_${letter}`, kind: 'native', value: `${String.fromCodePoint(0x1f1e6 + i)}\u200b`,
    name: `regional_indicator_${letter}`, keywords: [letter, 'letter', 'regional indicator'],
  };
});

export function spaceIconUrl(icon: string | null | undefined, origin: string | undefined): string | undefined {
  if (!icon) return undefined;
  return icon.startsWith('http') || icon.startsWith('/') ? icon : getApiForOrigin(origin ?? '').uploads.url(icon);
}

export function useEmojiSections(tone = 0, frequent: string[] = []): EmojiSection[] {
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
      return items.length ? [{ id: `space_${space.id}`, kind: 'space', title: space.name, iconUrl: spaceIconUrl(space.icon, space._instanceOrigin), items }] : [];
    });
    const categories = (data?.categories ?? []).filter(category => category.id !== 'frequent').map((category): EmojiSection => ({
      id: category.id, kind: 'category', title: category.id,
      items: category.emojis.flatMap((id): PickerItem[] => {
        const emoji = data?.emojis[id];
        const value = (emoji?.skins[tone] ?? emoji?.skins[0])?.native;
        return emoji && value ? [{ key: id, kind: 'native', value, name: id, keywords: [emoji.name, ...emoji.keywords] }] : [];
      }).concat(category.id === 'symbols' ? REGIONAL_INDICATORS : []),
    })).filter(section => section.items.length);
    const byValue = new Map(custom.flatMap(s => s.items).map(item => [item.value, item]));
    for (const item of categories.flatMap(s => s.items)) {
      byValue.set(item.value, item);
      for (const skin of data?.emojis[item.key]?.skins ?? []) {
        byValue.set(skin.native, { ...item, value: skin.native });
      }
    }
    const recent = frequent.flatMap(value => {
      const item = byValue.get(value);
      return item ? [{ ...item, key: value }] : [];
    }).slice(0, 18);
    return [...(recent.length ? [{ id: 'frequent', kind: 'category' as const, title: 'frequent', items: recent }] : []), ...custom, ...categories];
  }, [spaces, bySpace, data, tone, frequent]);
}

export function searchItems(sections: EmojiSection[], query: string): PickerItem[] {
  const term = query.trim().toLowerCase();
  return [...sections.filter(s => s.kind === 'space'), ...sections.filter(s => s.kind === 'category' && s.id !== 'frequent')]
    .flatMap(s => s.items).filter(item => [item.name, ...item.keywords].some(word => word.toLowerCase().includes(term))).slice(0, 200);
}
