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
    useStickerStore.setState({ stickersBySpace: { s: [sticker] }, statusBySpace: {} });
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
    fireEvent.click(screen.getByRole('button', { name: 'Delete smile' }));
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('s', 'e1'));
  });

  it('shows the count and renames on blur', async () => {
    render(<SpaceStickersPanel spaceId="s" />);
    expect(screen.getByText('1 / 60')).toBeTruthy();
    const input = screen.getByRole('textbox', { name: 'Name of sticker smile' });
    fireEvent.change(input, { target: { value: 'grin' } });
    fireEvent.blur(input);
    await waitFor(() => expect(api.rename).toHaveBeenCalledWith('s', 'e1', 'grin'));
  });

  it('rejects an invalid name without calling the API', async () => {
    render(<SpaceStickersPanel spaceId="s" />);
    const input = screen.getByRole('textbox', { name: 'Name of sticker smile' });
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
  it('reports unsupported formats', async () => {
    render(<SpaceStickersPanel spaceId="s" />);
    fireEvent.change(screen.getByLabelText('Upload stickers'), { target: { files: [new File(['x'], 'bad.svg', { type: 'image/svg+xml' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('bad.svg: Only PNG, JPEG, WebP and GIF are supported');
    expect(api.upload).not.toHaveBeenCalled();
  });

  it('reports all files skipped at the limit in one message', async () => {
    const existing = Array.from({ length: 59 }, (_, i) => ({ ...sticker, id: String(i) }));
    useStickerStore.setState({ stickersBySpace: { s: existing } });
    api.list.mockResolvedValue([...existing, sticker]);
    render(<SpaceStickersPanel spaceId="s" />);
    fireEvent.change(screen.getByLabelText('Upload stickers'), { target: { files: ['one.png', 'two.png', 'three.png'].map(name => new File(['x'], name, { type: 'image/png' })) } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Limit of 60 stickers: skipped two.png, three.png');
    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it('loads a missing catalog and allows retry after failure', async () => {
    useStickerStore.setState({ stickersBySpace: {} });
    api.list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    render(<SpaceStickersPanel spaceId="s" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load stickers');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('There are no stickers in this space yet')).toBeInTheDocument();
    expect(api.list.mock.calls).toEqual([['s'], ['s']]);
  });

  it('shows an empty catalog without reloading', () => {
    useStickerStore.setState({ stickersBySpace: { s: [] } });
    render(<SpaceStickersPanel spaceId="s" />);
    expect(screen.getByText('There are no stickers in this space yet')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('includes the sticker name in accessible labels', () => {
    render(<SpaceStickersPanel spaceId="s" />);
    expect(screen.getByRole('textbox', { name: 'Name of sticker smile' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete smile' })).toHaveTextContent('Delete');
  });

});
