import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSpaceStore } from '../../../stores/spaceStore';
import { useEmojiStore } from '../../../stores/emojiStore';
import { recordEmojiUse } from '../../../utils/frequentEmojis';
import { ExpressionPicker } from './ExpressionPicker';

vi.mock('../../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn() } }));
vi.mock('../../../utils/emojiData', () => ({ loadEmojiData: async () => ({ categories: [{ id: 'people', emojis: ['tada', 'wave'] }, { id: 'symbols', emojis: [] }], emojis: { wave: { name: 'Wave', keywords: [], skins: [{ native: '👋' }, { native: '👋🏻' }] }, tada: { name: 'Party popper', keywords: ['celebration'], skins: [{ native: '🎉' }] } } }) }));
const token = `<:party:https://example.com/api/emojis/assets/${'a'.repeat(64)}.webp>`;
const spaces = useSpaceStore.getState().spaces;
beforeEach(() => {
  localStorage.clear();
  useSpaceStore.setState({ spaces: [{ id: 's', name: 'Space' }] as typeof spaces });
  useEmojiStore.getState().setEmojis('s', [{ id: 'e', spaceId: 's', name: 'party', assetId: 'a'.repeat(64), token, createdBy: null, createdAt: 1 }]);
});
afterEach(() => { cleanup(); localStorage.clear(); useSpaceStore.setState({ spaces }); useEmojiStore.setState({ emojisBySpace: {} }); });

it('finds custom and native emojis and selects their values', async () => {
  const onSelect = vi.fn();
  render(<ExpressionPicker onSelect={onSelect} />);
  await screen.findByRole('button', { name: 'tada' });
  fireEvent.change(screen.getByLabelText('Search emoji'), { target: { value: 'PARTY' } });
  fireEvent.click(screen.getByRole('button', { name: 'party' }));
  fireEvent.click(screen.getByRole('button', { name: 'tada' }));
  expect(onSelect.mock.calls).toEqual([[token], ['🎉']]);
});
it('collapses a section', async () => {
  render(<ExpressionPicker onSelect={vi.fn()} />);
  await screen.findByRole('button', { name: 'tada' });
  fireEvent.click(screen.getByRole('button', { name: 'Space', expanded: true }));
  expect(screen.queryByRole('button', { name: 'party' })).not.toBeInTheDocument();
});

it('shows valid frequent emojis including toned natives', async () => {
  recordEmojiUse('👋🏻'); recordEmojiUse(token); recordEmojiUse('<:missing:url>');
  render(<ExpressionPicker onSelect={vi.fn()} />);
  const heading = await screen.findByRole('button', { name: 'Frequently used', expanded: true });
  expect(heading.closest('section')?.querySelectorAll('[data-emoji-cell]')).toHaveLength(2);
});
it('applies skin tone in search and navigates cells by keyboard', async () => {
  const onSelect = vi.fn();
  render(<ExpressionPicker onSelect={onSelect} />);
  await screen.findByRole('button', { name: 'wave' });
  fireEvent.click(screen.getByRole('button', { name: 'Skin tone' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skin tone 1' }));
  const search = screen.getByLabelText('Search emoji');
  fireEvent.change(search, { target: { value: 'wave' } });
  fireEvent.keyDown(search, { key: 'ArrowDown' });
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(onSelect).toHaveBeenLastCalledWith('👋🏻');
  fireEvent.change(search, { target: { value: 'party' } });
  fireEvent.keyDown(search, { key: 'ArrowDown' });
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(onSelect).toHaveBeenLastCalledWith('🎉');
});

it('filters unavailable frequent items before limiting and restores a visible tab stop', async () => {
  recordEmojiUse('👋');
  for (let i = 0; i < 20; i++) recordEmojiUse(`missing${i}`);
  render(<ExpressionPicker onSelect={vi.fn()} />);
  const heading = await screen.findByRole('button', { name: 'Frequently used', expanded: true });
  expect(heading.closest('section')?.querySelector('[data-emoji-cell]')).toHaveAttribute('tabindex', '0');
  fireEvent.click(heading);
  expect(screen.getByRole('button', { name: 'party' })).toHaveAttribute('tabindex', '0');
});

it('estimates mobile section height from observed width and batches scroll measurements', async () => {
  let resize!: () => void;
  vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resize = callback; } observe() {} disconnect() {} });
  try {
    const { container } = render(<ExpressionPicker mobile onSelect={vi.fn()} />);
    const cell = await screen.findByRole('button', { name: 'tada' });
    const scroll = container.querySelector('[data-emoji-scroll]')!;
    Object.defineProperty(scroll, 'clientWidth', { value: 104 });
    await import('@testing-library/react').then(({ act }) => act(() => resize()));
    expect(cell.closest('section')?.style.containIntrinsicSize).toBe('auto 80px');
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    fireEvent.scroll(scroll); fireEvent.scroll(scroll);
    expect(raf).toHaveBeenCalledTimes(1);
    raf.mockRestore();
  } finally { vi.unstubAllGlobals(); }
});

it('resolves a stored space icon filename to an uploads URL', async () => {
  useSpaceStore.setState({ spaces: [{ id: 's', name: 'Space', icon: 'icon.png' }] as typeof spaces });
  const { container } = render(<ExpressionPicker onSelect={vi.fn()} />);
  await screen.findByRole('button', { name: 'tada' });
  const icons = [...container.querySelectorAll('img')].map(img => img.getAttribute('src'));
  expect(icons).toContain('/api/uploads/icon.png');
  expect(icons).not.toContain('icon.png');
});

it('lists the regional indicator letters at the end of the symbols', async () => {
  const onSelect = vi.fn();
  render(<ExpressionPicker onSelect={onSelect} />);
  await screen.findByRole('button', { name: 'tada' });
  fireEvent.change(screen.getByLabelText('Search emoji'), { target: { value: 'regional_indicator_z' } });
  fireEvent.click(screen.getByRole('button', { name: 'regional_indicator_z' }));
  expect(onSelect).toHaveBeenCalledWith('🇿\u200b');
});
it('shows a regional indicator letter among the frequent emojis', async () => {
  recordEmojiUse('🇿\u200b');
  render(<ExpressionPicker onSelect={vi.fn()} />);
  const heading = await screen.findByRole('button', { name: 'Frequently used', expanded: true });
  expect(heading.closest('section')?.querySelectorAll('[data-emoji-cell]')).toHaveLength(1);
});
