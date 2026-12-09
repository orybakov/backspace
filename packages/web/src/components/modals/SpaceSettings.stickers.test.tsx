import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via spaceStore -> chatStore -> useWebSocket -> voiceStore.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

import { MemoryRouter } from 'react-router-dom';
import { SpaceSettingsModal } from './SpaceSettings';
import { useSpaceStore, type TaggedSpace } from '../../stores/spaceStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useStickerStore } from '../../stores/stickerStore';
import { useUIStore } from '../../stores/uiStore';
import { api } from '../../api/client';
import { PermissionBits, permissionsToString } from '../../utils/permissions';

const space: TaggedSpace = {
  id: 'space-1',
  name: 'Aether Drift',
  icon: null,
  banner: null,
  avatarColor: 'lavender',
  ownerId: 'user-1',
  inviteCode: null,
  visibility: 'public',
  directoryListed: false,
  description: '',
  createdAt: 1,
  _instanceOrigin: '',
};

function seed(permissions: bigint): void {
  useSpaceStore.setState({
    spaces: [space],
    currentSpaceId: space.id,
    spacePermissions: new Map([[space.id, permissionsToString(permissions)]]),
  });
  useSettingsStore.setState({ isAdmin: false });
}

beforeEach(() => {
  useStickerStore.setState({ stickersBySpace: {}, statusBySpace: {} });
  vi.spyOn(api.spaceStickers, 'list').mockResolvedValue([]);
  vi.spyOn(api.explore, 'getJoinRequests').mockResolvedValue([]);
  useUIStore.setState({ activeModal: null, modalData: {}, isMobile: false });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SpaceSettingsModal sticker tab', () => {
  it('is shown with MANAGE_EXPRESSIONS and opens by deep link', async () => {
    seed(PermissionBits.MANAGE_EXPRESSIONS);
    render(<MemoryRouter><SpaceSettingsModal /></MemoryRouter>);
    act(() => { useUIStore.getState().openModal('spaceSettings', { tab: 'stickers' }); });
    await act(async () => {});
    expect(screen.getByText('0 / 60')).toBeInTheDocument();
  });

  it('is hidden without the permission', async () => {
    seed(0n);
    render(<MemoryRouter><SpaceSettingsModal /></MemoryRouter>);
    act(() => { useUIStore.getState().openModal('spaceSettings', { tab: 'stickers' }); });
    await act(async () => {});
    expect(screen.queryByText('0 / 60')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stickers' })).not.toBeInTheDocument();
  });
});
