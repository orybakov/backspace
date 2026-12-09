import { memo } from 'react';
import { CustomEmoji } from '../CustomEmoji';
import { Twemoji } from '../Twemoji';
import type { PickerItem } from './useEmojiSections';

export function EmojiImage({ item }: { item: PickerItem }) {
  return item.kind === 'custom' ? <CustomEmoji name={item.name} url={item.url!} size={32} /> : <Twemoji emoji={item.value} size={32} />;
}

export const EmojiGrid = memo(function EmojiGrid({ items, onSelect, onPreview, size = 40, section, focused, onFocusItem }: { items: PickerItem[]; onSelect: (value: string, keepOpen: boolean) => void; onPreview: (item: PickerItem | null) => void; size?: number; section: string; focused: string; onFocusItem: (key: string) => void }) {
  return <div data-emoji-grid className="grid justify-center" style={{ gridTemplateColumns: `repeat(auto-fill,${size}px)` }} onKeyDown={e => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-emoji-cell]');
    if (!button) return;
    const grid = e.currentTarget;
    const cells = Array.from(grid.querySelectorAll<HTMLButtonElement>('[data-emoji-cell]'));
    const index = cells.indexOf(button);
    const columns = Math.max(1, Math.floor(grid.clientWidth / size));
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); onSelect(items[index]!.value, e.shiftKey); return;
    }
    if (delta === undefined) return;
    e.preventDefault();
    const next = index + delta;
    if (cells[next]) { cells[next].focus(); return; }
    const grids = Array.from(grid.closest('[data-emoji-scroll]')?.querySelectorAll<HTMLElement>('[data-emoji-grid]') ?? []);
    const direction = Math.sign(delta);
    for (let i = grids.indexOf(grid) + direction; i >= 0 && i < grids.length; i += direction) {
      const adjacent = grids[i]!;
      const neighbors = adjacent.querySelectorAll<HTMLButtonElement>('[data-emoji-cell]');
      if (!neighbors.length || adjacent.closest('[hidden]')) continue;
      const adjacentColumns = Math.max(1, Math.floor(adjacent.clientWidth / size));
      const column = index % columns;
      const target = e.key === 'ArrowLeft' ? neighbors.length - 1 : e.key === 'ArrowRight' ? 0 :
        Math.min(neighbors.length - 1, (direction < 0 ? Math.floor((neighbors.length - 1) / adjacentColumns) * adjacentColumns : 0) + column);
      neighbors[target]?.focus();
      break;
    }
  }}>
    {items.map(item => { const key = `${section}:${item.key}`; return <button key={item.key} data-emoji-cell type="button" tabIndex={focused === key ? 0 : -1} aria-label={item.name} title={`:${item.name}:`} style={{ width: size, height: size }} className="flex items-center justify-center rounded-md hover:bg-interactive-hover focus:bg-interactive-selected" onClick={e => onSelect(item.value, e.shiftKey)} onMouseEnter={() => onPreview(item)} onMouseLeave={() => onPreview(null)} onFocus={() => { onFocusItem(key); onPreview(item); }} onBlur={() => onPreview(null)}><EmojiImage item={item} /></button>; })}
  </div>;
});
