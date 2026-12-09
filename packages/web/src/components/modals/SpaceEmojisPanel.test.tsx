import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpaceEmojisPanel } from './SpaceEmojisPanel';
import { useEmojiStore } from '../../stores/emojiStore';

const api = vi.hoisted(() => ({ list: vi.fn(), upload: vi.fn(), rename: vi.fn(), remove: vi.fn() }));
vi.mock('../../utils/crossStoreResolvers', () => ({ getApiForOrigin: () => ({ spaceEmojis: api }) }));
vi.mock('../../stores/spaceStore', () => ({
  useSpaceStore: Object.assign((selector: (s: unknown) => unknown) => selector({ members: [] }), { getState: () => ({ spaces: [{ id: 's', _instanceOrigin: '' }] }), subscribe: vi.fn() }),
}));

const emoji = { id: 'e1', spaceId: 's', name: 'smile', assetId: 'a'.repeat(64), token: `<:smile:https://chat.test/api/emojis/assets/${'a'.repeat(64)}.webp>`, createdBy: null, createdAt: 1 };

describe('SpaceEmojisPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEmojiStore.setState({ emojisBySpace: { s: [emoji] } });
    api.list.mockResolvedValue([emoji]);
  });

  it('shows the count and renames on blur', async () => {
    render(<SpaceEmojisPanel spaceId="s" />);
    expect(screen.getByText('1 / 200')).toBeTruthy();
    const input = screen.getByDisplayValue('smile');
    fireEvent.change(input, { target: { value: 'grin' } });
    fireEvent.blur(input);
    await waitFor(() => expect(api.rename).toHaveBeenCalledWith('s', 'e1', 'grin'));
  });

  it('rejects an invalid name without calling the API', async () => {
    render(<SpaceEmojisPanel spaceId="s" />);
    const input = screen.getByDisplayValue('smile');
    fireEvent.change(input, { target: { value: 'x' } });
    fireEvent.blur(input);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(api.rename).not.toHaveBeenCalled();
  });

  it('uploads each chosen file under a name from its filename', async () => {
    const { container } = render(<SpaceEmojisPanel spaceId="s" />);
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'my cool-emoji.png', { type: 'image/png' })] } });
    await waitFor(() => expect(api.upload).toHaveBeenCalledWith('s', 'my_cool_emoji', expect.any(String)));
  });
});
