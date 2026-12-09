import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSpaceStore } from '../../../stores/spaceStore';
import { useEmojiStore } from '../../../stores/emojiStore';
import { recordEmojiUse } from '../../../utils/frequentEmojis';
import { ExpressionPicker } from './ExpressionPicker';

vi.mock('../../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn() } }));
vi.mock('../../../utils/emojiData', () => ({ loadEmojiData: async () => ({ categories: [{ id: 'people', emojis: ['tada', 'wave'] }], emojis: { wave: { name: 'Wave', keywords: [], skins: [{ native: '👋' }, { native: '👋🏻' }] }, tada: { name: 'Party popper', keywords: ['celebration'], skins: [{ native: '🎉' }] } } }) }));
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
