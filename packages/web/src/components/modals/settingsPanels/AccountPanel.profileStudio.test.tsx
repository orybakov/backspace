import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE_STYLE, type User } from '@backspace/shared';
import { AccountPanel } from './AccountPanel';
import { api } from '../../../api/client';
import { useAuthStore } from '../../../stores/authStore';
vi.mock('../../../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn(() => ({ setOutputDevice: vi.fn(), setVolume: vi.fn() })) },
}));

const user: User = {
  id: 'owner', username: 'owner', displayName: 'Owner', avatar: null, banner: null,
  accentColor: null, avatarColor: null, bio: 'Saved bio', customStatus: 'Saved status', status: 'online',
  isAdmin: false, isDeleted: false, discoverable: true, showActivity: true, createdAt: 1,
  homeInstance: null, homeUserId: null, profileStyle: null,
};
beforeEach(() => { vi.spyOn(api.games, 'search').mockResolvedValue({ games: [] }); useAuthStore.setState({ user: { ...user }, error: null }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ user: null }); });
const aurora = () => within(screen.getByRole('group', { name: 'Background' })).getByRole('button', { name: 'Aurora' });
describe('real AccountPanel Profile Studio integration', () => {
  it('adds manual titles, rejects duplicates, and saves only the game list', async () => {
    const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...user, ...data }) as User);
    render(<AccountPanel />);
    const input = screen.getByLabelText('Game collection');
    fireEvent.change(input, { target: { value: '  Portal 2  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
    fireEvent.change(input, { target: { value: 'portal 2' } });
    expect(screen.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ cosmetics: { games: ['Portal 2'], gameApps: [{ id: 620, title: 'Portal 2' }] } }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Remove: Portal 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith({ cosmetics: { games: [], gameApps: [] } }));
  });
  it('selects and persists a debounced out-of-catalog result and discards stale requests on account switch', async () => {
    const game = { id: 1234567, title: 'Outside the catalog' };
    const search = vi.mocked(api.games.search).mockResolvedValue({ games: [game] });
    const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...user, ...data }) as User);
    render(<AccountPanel />);
    const input = screen.getByLabelText('Game collection');
    fireEvent.change(input, { target: { value: 'Out' } });
    fireEvent.change(input, { target: { value: 'Outside' } });
    expect(search).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: game.title }));
    expect(search).toHaveBeenCalledExactlyOnceWith('Outside');
    expect(document.querySelector(`img[src="/api/games/art/${game.id}"]`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ cosmetics: { games: [game.title], gameApps: [game] } }));
    let release!: (value: { games: typeof game[] }) => void;
    search.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    fireEvent.change(input, { target: { value: 'Other' } });
    await waitFor(() => expect(search).toHaveBeenCalledWith('Other'));
    act(() => { useAuthStore.getState().setUser({ ...user, id: 'another' }); });
    await act(async () => { release({ games: [game] }); });
    expect(input).toHaveValue('');
    expect(screen.queryByText(game.title)).toBeNull();
  });
  it('preserves every local draft through unrelated same-account WS changes and saves with the real action', async () => {
    const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...useAuthStore.getState().user!, ...data }) as User);
    render(<AccountPanel />);
    fireEvent.click(aurora());
    fireEvent.change(screen.getByLabelText('About Me'), { target: { value: 'Unsaved biography' } });
    fireEvent.change(screen.getByLabelText('Display Name'), { target: { value: 'My draft name' } });
    act(() => { useAuthStore.getState().setUser({ ...user, customStatus: 'Remote status', status: 'idle' }); });
    expect(screen.getByLabelText('About Me')).toHaveValue('Unsaved biography');
    expect(screen.getByLabelText('Display Name')).toHaveValue('My draft name');
    expect(aurora()).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('[data-profile-preview]')!.textContent).toContain('Remote status');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({
      profileStyle: { ...DEFAULT_PROFILE_STYLE, background: 'aurora' }, bio: 'Unsaved biography', displayName: 'My draft name',
    })));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    expect(useAuthStore.getState().user?.profileStyle?.background).toBe('aurora');
    expect(useAuthStore.getState().user?.status).toBe('idle');
  }, 30_000);
  it('cancel restores server baseline; styling reset is draft-only until save', async () => {
    const style = { ...DEFAULT_PROFILE_STYLE, background: 'ocean', frame: 'halo' } as const;
    useAuthStore.setState({ user: { ...user, profileStyle: style } });
    const update = vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...user, ...data }) as User);
    render(<AccountPanel />);
    fireEvent.click(aurora());
    fireEvent.change(screen.getByLabelText('About Me'), { target: { value: 'Discard me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset', exact: true }));
    expect(screen.getByLabelText('About Me')).toHaveValue(user.bio);
    expect(document.querySelector('[data-profile-preview]')!.className).toContain('profile-bg-ocean');
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset styling' }));
    expect(useAuthStore.getState().user?.profileStyle).toEqual(style);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ profileStyle: null }));
    await waitFor(() => expect(useAuthStore.getState().user?.profileStyle).toBeNull());
  });
  it('acknowledges trimmed successful save without leaving a phantom dirty draft', async () => {
    vi.spyOn(api.users, 'update').mockImplementation(async data => ({ ...user, ...data }) as User);
    render(<AccountPanel />);
    fireEvent.change(screen.getByLabelText('Display Name'), { target: { value: '  Trimmed name  ' } });
    fireEvent.change(screen.getByLabelText('About Me'), { target: { value: '  Trimmed bio  ' } });
    fireEvent.change(screen.getByLabelText('Custom Status'), { target: { value: '  Trimmed status  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    expect(screen.getByLabelText('Display Name')).toHaveValue('Trimmed name');
    expect(screen.getByLabelText('About Me')).toHaveValue('Trimmed bio');
    expect(screen.getByLabelText('Custom Status')).toHaveValue('Trimmed status');
  });
  it('failed server save retains the live draft and exposes error without reverting baseline', async () => {
    vi.spyOn(api.users, 'update').mockRejectedValue(new Error('Save unavailable'));
    render(<AccountPanel />);
    fireEvent.click(aurora());
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('Save unavailable')).toBeTruthy());
    expect(aurora()).toHaveAttribute('aria-pressed', 'true');
    expect(useAuthStore.getState().user?.profileStyle).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled();
  });
});
