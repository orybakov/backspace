import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE_STYLE, type User } from '@backspace/shared';
import { UserProfileModal } from './UserProfileModal';
import { api } from '../../api/client';
import { useUIStore } from '../../stores/uiStore';
import { useAuthStore } from '../../stores/authStore';
import { useSpaceStore } from '../../stores/spaceStore';
vi.mock('../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn(() => ({ setOutputDevice: vi.fn() })) } }));
vi.mock('../../utils/mutuals', () => ({ loadFederatedMutuals: vi.fn(async () => ({ mutualFriends: [], mutualSpaces: [] })) }));
const native: User = {
  id: 'owner', username: 'owner', displayName: 'Owner', avatar: null, banner: null,
  accentColor: null, avatarColor: null, bio: null, customStatus: null, status: 'online',
  isAdmin: false, isDeleted: false, discoverable: true, showActivity: true, createdAt: 1,
  homeInstance: null, homeUserId: null, profileStyle: null,
};
const style = { ...DEFAULT_PROFILE_STYLE, background: 'aurora', frame: 'halo' } as const;
beforeEach(() => {
  useSpaceStore.setState({ userViews: new Map() });
  useAuthStore.setState({ user: { ...native, id: 'viewer' } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); useUIStore.getState().closeModal(); useSpaceStore.setState({ userViews: new Map() }); });
describe('public Profile Studio modal real-store integration', () => {
  it('shows public game titles only while the collection is nonempty', async () => {
    vi.spyOn(api.users, 'get').mockResolvedValue({ ...native, cosmetics: { games: ['Portal 2', 'Outside the catalog'], gameApps: [{id: 1234567, title: 'Outside the catalog'}] } });
    useUIStore.getState().openModal('userProfile', { userId: native.id, user: native });
    render(<MemoryRouter><UserProfileModal /></MemoryRouter>);
    const gamesTab = await screen.findByRole('button', { name: 'Game collection' });
    act(() => gamesTab.click());
    expect(screen.getByText('Portal 2')).toBeTruthy();
    expect(screen.getByText('Outside the catalog')).toBeTruthy();
    expect(document.querySelector('img[src="/api/games/art/1234567"]')).toBeTruthy();
    act(() => { useSpaceStore.getState().upsertUserView({ ...native, cosmetics: null }, ''); });
    expect(screen.queryByText('Portal 2')).toBeNull();
  });
  it('refreshes stale native Discover snapshot and reacts to canonical WS style/reset', async () => {
    const get = vi.spyOn(api.users, 'get').mockResolvedValue({ ...native, profileStyle: style });
    useUIStore.getState().openModal('userProfile', { userId: native.id, user: native });
    render(<MemoryRouter><UserProfileModal /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector('[data-public-profile]')!.className).toContain('profile-bg-aurora'));
    expect(get).toHaveBeenCalledWith(native.id);
    expect(document.querySelector('.profile-frame-halo')).toBeTruthy();
    act(() => { useSpaceStore.getState().upsertUserView({ ...native, profileStyle: null }, ''); });
    expect(document.querySelector('[data-public-profile]')!.className).toContain('profile-bg-default');
    expect(document.querySelector('.profile-frame-halo')).toBeNull();
  });
  it('never resurrects an old style when a native GET finishes after a newer WS reset', async () => {
    let release!: (value: User) => void;
    vi.spyOn(api.users, 'get').mockImplementation(() => new Promise<User>(resolve => { release = resolve; }));
    useUIStore.getState().openModal('userProfile', { userId: native.id, user: { ...native, profileStyle: style } });
    render(<MemoryRouter><UserProfileModal /></MemoryRouter>);
    await act(async () => { useSpaceStore.getState().upsertUserView({ ...native, profileStyle: null }, ''); });
    expect(document.querySelector('[data-public-profile]')!.className).toContain('profile-bg-default');
    await act(async () => { release({ ...native, profileStyle: style }); });
    expect(document.querySelector('[data-public-profile]')!.className).toContain('profile-bg-default');
    expect([...useSpaceStore.getState().userViews.values()][0].user.profileStyle).toBeNull();
    expect(document.querySelector('.profile-frame-halo')).toBeNull();
  });
  it('never fetches a remote snapshot by an instance-local ID but applies asset-free canonical style', async () => {
    const remote: User = { ...native, id: 'replica-local-id', username: 'owner@orbit.test', homeUserId: 'home-id', homeInstance: 'orbit.test' };
    const get = vi.spyOn(api.users, 'get');
    useUIStore.getState().openModal('userProfile', { userId: remote.id, user: remote });
    render(<MemoryRouter><UserProfileModal /></MemoryRouter>);
    expect(get).not.toHaveBeenCalled();
    await act(async () => { useSpaceStore.getState().upsertUserView({ ...remote, id: 'home-id', profileStyle: style }, 'https://orbit.test'); });
    expect(document.querySelector('[data-public-profile]')!.className).toContain('profile-bg-aurora');
    expect(document.querySelector('.profile-frame-halo')).toBeTruthy();
  });
});
