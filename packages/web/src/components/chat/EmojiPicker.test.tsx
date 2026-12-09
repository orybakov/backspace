import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { useSpaceStore } from '../../stores/spaceStore';
import { useEmojiStore } from '../../stores/emojiStore';
import { EmojiPicker } from './EmojiPicker';
import { ReactionPickerPopover } from './ReactionPickerPopover';
vi.mock('@emoji-mart/react', () => ({ default: ({ custom, onEmojiSelect }: { custom: { emojis: { id: string; name: string }[] }[]; onEmojiSelect: (emoji: { id: string }) => void }) => <button onClick={() => onEmojiSelect(custom[0]!.emojis[0]!)}>{custom[0]?.emojis[0]?.name}</button> }));
it('passes custom token through the picker and reaction popover', () => {
  const spaces = useSpaceStore.getState().spaces;
  const token = `<:party:https://example.com/api/emojis/assets/${'a'.repeat(64)}.webp>`;
  useSpaceStore.setState({ spaces: [{ id: 's', name: 'Space' }] as typeof spaces });
  useEmojiStore.getState().setEmojis('s', [{ id: 'e', spaceId: 's', name: 'party', assetId: 'a'.repeat(64), token, createdBy: null, createdAt: 1 }]);
  const select = vi.fn();
  try {
    const view = render(<EmojiPicker onEmojiSelect={select} stickers={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'party' }));
    expect(select).toHaveBeenLastCalledWith({ native: token });
    view.rerender(<ReactionPickerPopover anchorEl={document.createElement('button')} onEmojiSelect={select} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'party' }));
    expect(select).toHaveBeenCalledTimes(2);
    expect(select).toHaveBeenLastCalledWith({ native: token });
  } finally {
    useSpaceStore.setState({ spaces });
    useEmojiStore.setState({ emojisBySpace: {} });
  }
});

vi.mock('../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn() } }));
