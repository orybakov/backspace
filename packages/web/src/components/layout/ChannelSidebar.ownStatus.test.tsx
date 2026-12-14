import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { User } from '@backspace/shared';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via the voice components and stores.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));
vi.mock('../../hooks/useHubUpdateState', () => ({
  useHubUpdateState: () => ({ state: 'current', version: '1.2.0' }),
}));

import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { ChannelSidebar } from './ChannelSidebar';

function user(fields: Partial<User> & Pick<User, 'id' | 'username'>): User {
  return {
    displayName: null, avatar: null, banner: null, accentColor: null, avatarColor: null,
    bio: null, status: 'online', customStatus: null, isAdmin: false, createdAt: 1, homeInstance: null,
    homeUserId: null, replicatedInstances: [], ...fields,
  } as User;
}

/** The status dot on the avatar in the user area at the bottom of the sidebar. */
function ownDotClass(username: string): string {
  const handle = screen.getByText(`@${username}`);
  const area = handle.closest('div.group');
  const dot = area?.querySelector('[data-avatar] > div.absolute');
  if (!dot) throw new Error('no status dot in the user area');
  return dot.className;
}

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/channels/@me']}>
      <ChannelSidebar />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useChatStore.setState({ currentChannelId: null });
  useSpaceStore.setState({ spaces: [], currentSpaceId: null, channels: [], dmChannels: [] });
  useUIStore.setState({ showDms: true });
});

afterEach(() => {
  useAuthStore.setState({ user: null, trueHomeStatus: null });
});

describe('ChannelSidebar user area', () => {
  it('updates the name and background when profile styling is equipped or cleared', () => {
    const me = user({ id: 'me', username: 'wallytag', displayName: 'WallyTag', accentColor: '#b4a6ff' });
    const cosmetics = { font: 'script', nameFx: 'shimmer', cardFrom: '#123456', cardTo: '#101020' } as const;
    useAuthStore.setState({ user: { ...me, cosmetics } });
    renderSidebar();

    const name = screen.getByText('WallyTag');
    const area = screen.getByText('@wallytag').closest<HTMLElement>('.user-area-bar')!;
    const controls = Array.from(area.querySelectorAll('.user-area-control'));
    expect(controls.map(group => group.querySelectorAll('button').length)).toEqual([2, 2, 1]);
    expect(name.dataset.nameFont).toBe('script');
    expect(name.dataset.nameFx).toBe('shimmer');
    expect(name.style.getPropertyValue('--profile-accent')).toBeTruthy();
    expect(area.style.backgroundImage).toContain('linear-gradient');

    act(() => useAuthStore.setState({ user: { ...me, cosmetics: { ...cosmetics, plate: 'ghostline' } } }));
    expect(area.dataset.plate).toBe('ghostline');
    expect(area.style.backgroundImage).toBe('');
    expect(area.classList.contains('user-area-themed')).toBe(true);

    act(() => useAuthStore.setState({ user: me }));
    expect(area.dataset.plate).toBeUndefined();
    expect(area.classList.contains('user-area-themed')).toBe(false);
    expect(area.style.backgroundImage).toBe('');
    expect(name.dataset.nameFont).toBeUndefined();
    expect(name.dataset.nameFx).toBeUndefined();
  });

  it("shows a replicated session's chosen status, not the page instance's projection", () => {
    // erin@nova signed in directly on this instance. The page instance's view
    // of her says online; her true home says Do Not Disturb.
    const erin = user({
      id: 'erin-here', username: 'erin@nova.example', status: 'online',
      homeInstance: 'nova.example', homeUserId: 'erin-nova',
    });
    useAuthStore.setState({ user: erin, trueHomeStatus: 'dnd' });

    renderSidebar();

    expect(ownDotClass('erin@nova.example')).toContain('bg-status-dnd');
  });

  it("shows a native session's own status", () => {
    const jannis = user({ id: 'jannis', username: 'jannis', status: 'idle' });
    useAuthStore.setState({ user: jannis, trueHomeStatus: null });

    renderSidebar();

    expect(ownDotClass('jannis')).toContain('bg-status-idle');
  });
});
