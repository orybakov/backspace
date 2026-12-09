import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSpaceStore } from '../../../stores/spaceStore';
import { useEmojiStore } from '../../../stores/emojiStore';
import { ExpressionPicker } from './ExpressionPicker';

vi.mock('../../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn() } }));
vi.mock('../../../utils/emojiData', () => ({ loadEmojiData: async () => ({ categories: [{ id: 'people', emojis: ['tada'] }], emojis: { tada: { name: 'Party popper', keywords: ['celebration'], skins: [{ native: '🎉' }] } } }) }));
const token = `<:party:https://example.com/api/emojis/assets/${'a'.repeat(64)}.webp>`;
const spaces = useSpaceStore.getState().spaces;
beforeEach(() => {
  useSpaceStore.setState({ spaces: [{ id: 's', name: 'Space' }] as typeof spaces });
  useEmojiStore.getState().setEmojis('s', [{ id: 'e', spaceId: 's', name: 'party', assetId: 'a'.repeat(64), token, createdBy: null, createdAt: 1 }]);
});
afterEach(() => { cleanup(); useSpaceStore.setState({ spaces }); useEmojiStore.setState({ emojisBySpace: {} }); });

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
