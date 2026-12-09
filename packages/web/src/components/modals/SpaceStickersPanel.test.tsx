import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpaceStickersPanel } from './SpaceStickersPanel';
import { useStickerStore } from '../../stores/stickerStore';

const api = vi.hoisted(() => ({ list: vi.fn(), upload: vi.fn(), rename: vi.fn(), remove: vi.fn() }));
vi.mock('../../utils/crossStoreResolvers', () => ({ getApiForOrigin: () => ({ spaceStickers: api }) }));
vi.mock('../../stores/spaceStore', () => ({
  useSpaceStore: Object.assign((selector: (s: unknown) => unknown) => selector({ members: [] }), { getState: () => ({ spaces: [{ id: 's', _instanceOrigin: '' }] }), subscribe: vi.fn() }),
}));

const sticker = { id: 'e1', spaceId: 's', name: 'smile', assetId: 'a'.repeat(64), token: `sticker:https://chat.test/api/stickers/assets/${'a'.repeat(64)}.webp`, createdBy: null, createdAt: 1 };

describe('SpaceStickersPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStickerStore.setState({ stickersBySpace: { s: [sticker] } });
    api.list.mockResolvedValue([sticker]);
  });

  it('disables uploads at the limit', () => {
    useStickerStore.setState({ stickersBySpace: { s: Array.from({ length: 60 }, (_, i) => ({ ...sticker, id: String(i) })) } });
    render(<SpaceStickersPanel spaceId="s" />);
    expect(screen.getByText('60 / 60')).toBeTruthy();
    expect(screen.getByLabelText('Upload stickers')).toBeDisabled();
  });

  it('requires confirmation to delete', async () => {
    render(<SpaceStickersPanel spaceId="s" />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('s', 'e1'));
  });

  it('shows the count and renames on blur', async () => {
    render(<SpaceStickersPanel spaceId="s" />);
    expect(screen.getByText('1 / 60')).toBeTruthy();
    const input = screen.getByDisplayValue('smile');
    fireEvent.change(input, { target: { value: 'grin' } });
    fireEvent.blur(input);
    await waitFor(() => expect(api.rename).toHaveBeenCalledWith('s', 'e1', 'grin'));
  });

  it('rejects an invalid name without calling the API', async () => {
    render(<SpaceStickersPanel spaceId="s" />);
    const input = screen.getByDisplayValue('smile');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(api.rename).not.toHaveBeenCalled();
  });

  it('uploads each chosen file under a name from its filename', async () => {
    const { container } = render(<SpaceStickersPanel spaceId="s" />);
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'my cool-sticker.png', { type: 'image/png' })] } });
    await waitFor(() => expect(api.upload).toHaveBeenCalledWith('s', 'my cool-sticker', expect.any(String)));
  });
});
