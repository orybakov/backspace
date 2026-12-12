import { describe, it, expect, vi, beforeEach } from 'vitest';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via the stores.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { useChatStore } from '../../stores/chatStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { SpaceSidebar } from './SpaceSidebar';

function renderAt(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <SpaceSidebar />
    </MemoryRouter>,
  );
}

function railButton(name: string): HTMLElement {
  return screen.getByTitle(name);
}

beforeEach(() => {
  useChatStore.setState({ currentChannelId: null });
  useSpaceStore.setState({ spaces: [], currentSpaceId: null, channels: [], dmChannels: [], folders: [], spaceLayout: [] });
  useUIStore.setState({ showDms: false });
});

describe('SpaceSidebar @me item', () => {
  it('is active on /backspace, which is reached from the DM sidebar', () => {
    renderAt('/backspace');
    expect(railButton('Direct Messages')).toHaveAttribute('aria-current', 'page');
    expect(railButton('Explore Spaces')).not.toHaveAttribute('aria-current');
  });

  it('is not active on /explore, where the Explore action is', () => {
    renderAt('/explore');
    expect(railButton('Direct Messages')).not.toHaveAttribute('aria-current');
    expect(railButton('Explore Spaces')).toHaveAttribute('aria-current', 'page');
  });

  it('is active on the DM home', () => {
    useUIStore.setState({ showDms: true });
    renderAt('/channels/@me');
    expect(railButton('Direct Messages')).toHaveAttribute('aria-current', 'page');
  });
});

describe('SpaceSidebar shop shortcut', () => {
  it('stays outside the scrollable list and does not push a second shop entry', () => {
    function Back() {
      const navigate = useNavigate();
      return <button onClick={() => navigate(-1)}>Back</button>;
    }
    render(<MemoryRouter initialEntries={['/explore']}><SpaceSidebar /><Back /></MemoryRouter>);
    const shop = railButton('Cosmetics Shop');
    expect(shop.closest('.overflow-y-auto')).toBeNull();
    expect(railButton('Explore Spaces').closest('.overflow-y-auto')).not.toBeNull();
    fireEvent.click(shop);
    expect(shop).toHaveAttribute('aria-current', 'page');
    fireEvent.click(shop);
    fireEvent.click(screen.getByText('Back'));
    expect(railButton('Explore Spaces')).toHaveAttribute('aria-current', 'page');
  });

  it('lights only its own rail button on /shop', () => {
    renderAt('/shop');
    expect(railButton('Cosmetics Shop')).toHaveAttribute('aria-current', 'page');
    expect(railButton('Direct Messages')).not.toHaveAttribute('aria-current');
  });
});
