import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EmojiGrid } from './EmojiGrid';
import type { PickerItem } from './useEmojiSections';

it('navigates across empty and collapsed sections with partial rows', () => {
  const props = { onSelect: vi.fn(), onPreview: vi.fn(), onFocusItem: vi.fn(), focused: '' };
  const items = (prefix: string, count: number): PickerItem[] => Array.from({ length: count }, (_, i) => ({ key: `${i}`, name: `${prefix}${i}`, value: '😀', kind: 'native', keywords: [] }));
  const { container } = render(<div data-emoji-scroll>
    <EmojiGrid section="a" items={items('a', 5)} {...props} />
    <EmojiGrid section="empty" items={[]} {...props} />
    <section><button aria-expanded={false}>Collapsed</button></section>
    <EmojiGrid section="b" items={items('b', 2)} {...props} />
  </div>);
  container.querySelectorAll('[data-emoji-grid]').forEach(grid => Object.defineProperty(grid, 'clientWidth', { value: 120 }));
  const key = (from: string, arrow: string, to: string) => {
    const cell = screen.getByRole('button', { name: from });
    cell.focus(); fireEvent.keyDown(cell, { key: arrow });
    expect(screen.getByRole('button', { name: to })).toHaveFocus();
  };
  key('a4', 'ArrowRight', 'b0');
  key('b0', 'ArrowLeft', 'a4');
  key('a2', 'ArrowDown', 'b1');
  key('b0', 'ArrowUp', 'a3');
});
