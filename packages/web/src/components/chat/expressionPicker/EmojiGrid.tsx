import { CustomEmoji } from '../CustomEmoji';
import { Twemoji } from '../Twemoji';
import type { PickerItem } from './useEmojiSections';

export function EmojiImage({ item }: { item: PickerItem }) {
  return item.kind === 'custom' ? <CustomEmoji name={item.name} url={item.url!} size={32} /> : <Twemoji emoji={item.value} size={32} />;
}

export function EmojiGrid({ items, onSelect, onPreview }: { items: PickerItem[]; onSelect: (value: string) => void; onPreview: (item: PickerItem | null) => void }) {
  return <div className="grid grid-cols-[repeat(auto-fill,40px)] justify-center">
    {items.map(item => <button key={item.key} type="button" aria-label={item.name} title={`:${item.name}:`} className="flex h-10 w-10 items-center justify-center rounded-md hover:bg-interactive-hover focus:bg-interactive-selected" onClick={() => onSelect(item.value)} onMouseEnter={() => onPreview(item)} onMouseLeave={() => onPreview(null)} onFocus={() => onPreview(item)} onBlur={() => onPreview(null)}><EmojiImage item={item} /></button>)}
  </div>;
}
