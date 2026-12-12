import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { InstanceInfoResponse } from '@backspace/shared';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via the voice screens and stores.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useVisualViewportInset } from '../../hooks/useVisualViewportInset';
import { useUIStore } from '../../stores/uiStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { PermissionBits } from '../../utils/permissions';
import { api } from '../../api/client';
import { __resetHomeInstanceInfoForTests } from '../../hooks/useHomeInstanceInfo';
import { MobileShell, mobileScreenMap } from './MobileShell';

vi.mock('../../hooks/useVisualViewportInset');
vi.mock('../shop/ShopPage', () => ({ ShopPage: () => null }));
vi.mock('./MobileVoiceFullScreen', () => ({ MobileVoiceFullScreen: () => null }));
vi.mock('./MobileMembersScreen', () => ({ MobileMembersScreen: () => null }));
vi.mock('./MobileChatScreen', () => ({
  MobileChatScreen: () => <button onClick={useUIStore.getState().popMobileScreen}>Close chat</button>,
}));

const closedViewport = {
  value: 'var(--safe-bottom)', keyboardOpen: false, textInputFocused: false, height: null, offsetTop: null,
};
const originalLocation = window.location.href;
const originalHistoryState = window.history.state;

beforeEach(() => {
  useUIStore.setState({ mobileScreen: 'spaces', mobileStack: [] });
  vi.mocked(useVisualViewportInset).mockReturnValue(closedViewport);
  __resetHomeInstanceInfoForTests();
  vi.spyOn(api.instance, 'info').mockReturnValue(new Promise<InstanceInfoResponse>(() => {}));
});

afterEach(() => {
  cleanup();
  window.history.replaceState(originalHistoryState, '', originalLocation);
  vi.restoreAllMocks();
  __resetHomeInstanceInfoForTests();
});

describe('MobileShell: backspace screen', () => {
  it('renders the Backspace page under the mobile header, without the page top bar', () => {
    const renderScreen = mobileScreenMap['backspace'];
    expect(renderScreen).toBeDefined();

    render(<MemoryRouter>{renderScreen?.()}</MemoryRouter>);

    const headings = screen.getAllByRole('heading', { level: 1, name: 'Shwift' });
    // The mobile header's title, then the page's own heading.
    expect(headings).toHaveLength(2);
    expect(headings[0]?.closest('header')?.querySelector('button')).not.toBeNull();
    expect(screen.getByText('Open-source chat you can host yourself.')).toBeInTheDocument();
    // The page's top bar is the only place the member-list toggle lives.
    expect(screen.queryByRole('button', { name: 'Toggle Member List' })).toBeNull();
  });

  it('gives the page only the height the header leaves', () => {
    render(<MemoryRouter>{mobileScreenMap['backspace']?.()}</MemoryRouter>);

    // jsdom does no layout, so this pins the structure: the page's root is
    // `h-full`, and only a `flex-1 min-h-0` parent keeps that from resolving
    // to the whole screen and pushing the page's end under the stack's clip.
    const pageHeading = screen.getAllByRole('heading', { level: 1, name: 'Shwift' })[1];
    const pageRoot = pageHeading?.closest('.bg-surface-chat');
    expect(pageRoot).not.toBeNull();
    expect(pageRoot?.parentElement).toHaveClass('flex-1', 'min-h-0', 'flex', 'flex-col');
  });
});

function RouteStatus() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  return <output aria-label="Current route">{navigationType}: {pathname}</output>;
}

function OpenChats() {
  const navigate = useNavigate();
  return <>
    <button onClick={() => navigate('/channels/@me/a')}>Open A</button>
    <button onClick={() => navigate('/channels/@me/b')}>Open B</button>
  </>;
}

const stackScreens = () => useUIStore.getState().mobileStack.map(({ screen }) => screen);
const closeTop = () => useUIStore.getState().popMobileScreen();
const currentRoute = () => screen.getByLabelText('Current route');

describe('MobileShell navigation and viewport', () => {
  it('returns to the space selected in the strip rather than the old URL', async () => {
    const previous = useSpaceStore.getState();
    window.history.replaceState({ idx: 0, key: 'space-origin' }, '', '/channels/old');
    useSpaceStore.setState({ currentSpaceId: 'selected', loadSpaceDetail: vi.fn() });
    try {
      render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
      fireEvent.click(screen.getByRole('button', { name: 'Shop' }));
      act(closeTop);
      await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/selected'));
      expect(stackScreens()).toEqual([]);
    } finally {
      cleanup();
      useSpaceStore.setState(previous);
    }
  });

  it('recovers the DMs tab after reloading the shop without any in-memory origin snapshot', async () => {
    window.history.replaceState({ idx: 0, key: 'before-reload', shopReturnTab: 'dms' }, '', '/channels/@me');
    window.history.pushState({ idx: 1, key: 'reloaded-shop', usr: { shopShortcut: true } }, '', '/shop');
    render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
    act(closeTop);
    await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/@me'));
    expect(useUIStore.getState().mobileScreen).toBe('dms');
    expect(stackScreens()).toEqual([]);
  });

  it('keeps the shop route through a desktop round trip and pops back to DMs once', async () => {
    window.history.replaceState({ idx: 0, key: 'shop-origin' }, '', '/channels/@me');
    useUIStore.setState({ mobileScreen: 'dms', isMobile: true });
    const app = (mobile: boolean) => <BrowserRouter><RouteStatus />{mobile && <MobileShell />}</BrowserRouter>;
    const { rerender } = render(app(true));
    fireEvent.click(screen.getByRole('button', { name: 'Shop' }));
    expect(currentRoute()).toHaveTextContent('PUSH: /shop');
    expect(window.history.state.idx).toBe(1);
    expect(stackScreens()).toEqual(['shop']);
    rerender(app(false));
    act(() => useUIStore.getState().setIsMobile(false));
    expect(currentRoute()).toHaveTextContent('PUSH: /shop');
    expect(stackScreens()).toEqual([]);
    act(() => useUIStore.getState().setIsMobile(true));
    rerender(app(true));
    expect(stackScreens()).toEqual(['shop']);
    act(closeTop);
    await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/@me'));
    expect(window.history.state.shopReturnTab).toBe('dms');
    expect(useUIStore.getState().mobileScreen).toBe('dms');
    expect(stackScreens()).toEqual([]);
    act(() => window.history.forward());
    await waitFor(() => expect(stackScreens()).toEqual(['shop']));
    expect(currentRoute()).toHaveTextContent('POP: /shop');
  });

  it.each(['spaces', 'dms'] as const)('pushes just one browser entry on a %s row tap', async tab => {
    const previous = useSpaceStore.getState();
    const parent = tab === 'spaces' ? 'space' : '@me';
    window.history.replaceState({ idx: 0 }, '', '/channels/older-space');
    window.history.pushState({ idx: 1 }, '', '/channels/@me');
    useUIStore.setState({ mobileScreen: tab });
    useSpaceStore.setState({
      currentSpaceId: 'space', loadSpaceDetail: vi.fn(),
      spaces: [{ id: 'space', name: 'Team', icon: null, banner: null, avatarColor: null, ownerId: 'owner', inviteCode: null, visibility: 'public', directoryListed: false, description: null, createdAt: 0, _instanceOrigin: '' }],
      channels: [{ id: 'chat', name: 'General', type: 'text', spaceId: 'space', position: 0, topic: null, categoryId: null, createdAt: 0 }],
      channelToSpaceMap: new Map([['chat', 'space']]),
      channelPermissions: new Map([['chat', String(PermissionBits.VIEW_CHANNEL)]]),
      dmChannels: [{ id: 'chat', name: 'General', members: [], ownerId: 'owner', federatedId: null, ownerHomeInstance: null, ownerHomeUserId: null, createdAt: 0, metadataUpdatedAt: 0, lastMessage: null, icon: null }],
    });
    try {
      render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
      const push = vi.spyOn(window.history, 'pushState');
      fireEvent.click(screen.getByText('General'));
      expect(push).toHaveBeenCalledTimes(1);
      expect(stackScreens()).toEqual(['channel-chat']);
      expect(currentRoute()).toHaveTextContent(`PUSH: /channels/${parent}/chat`);
      act(closeTop);
      await waitFor(() => expect(currentRoute()).toHaveTextContent(new RegExp(`^${tab === 'dms' ? 'POP' : 'REPLACE'}: /channels/${parent}$`)));
      expect(stackScreens()).toEqual([]);
      if (tab === 'dms') {
        window.history.back();
        await waitFor(() => expect(currentRoute()).toHaveTextContent(/^POP: \/channels\/older-space$/));
        expect(stackScreens()).toEqual([]);
      }
    } finally {
      cleanup();
      useSpaceStore.setState(previous);
    }
  });

  it.each(['voice-full', 'members'])('consumes the %s history entry once on UI back', async (overlay) => {
    window.history.replaceState({ idx: 0 }, '', '/channels/older-space');
    window.history.pushState({ idx: 1 }, '', '/channels/@me');
    render(<BrowserRouter><MobileShell /><RouteStatus /><OpenChats /></BrowserRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
    expect(currentRoute()).toHaveTextContent('PUSH: /channels/@me/a');
    const chatHistoryKey = window.history.state.key;
    act(() => useUIStore.getState().pushMobileScreen(overlay));
    expect(stackScreens()).toEqual(['channel-chat', overlay]);

    act(() => { closeTop(); closeTop(); }); // A second tap before popstate must not go back twice.
    await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/@me/a'));
    expect(window.history.state.key).toBe(chatHistoryKey);
    expect(stackScreens()).toEqual(['channel-chat']);

    act(closeTop);
    await waitFor(() => expect(currentRoute()).toHaveTextContent(/^POP: \/channels\/@me$/));
    expect(stackScreens()).toEqual([]);
    window.history.back();
    await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/older-space'));
    expect(stackScreens()).toEqual([]);
  });

  it('uses the real prior route for UI back from a programmatic chat navigation', async () => {
    window.history.replaceState({ idx: 0 }, '', '/channels/@me');
    render(<BrowserRouter><MobileShell /><RouteStatus /><OpenChats /></BrowserRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open B' }));
    expect(currentRoute()).toHaveTextContent('PUSH: /channels/@me/b');
    expect(stackScreens()).toEqual(['channel-chat', 'channel-chat']);

    act(closeTop);
    await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/@me/a'));
    expect(useUIStore.getState().mobileStack.map(({ params }) => params?.channelId)).toEqual(['a']);
    act(closeTop);
    await waitFor(() => expect(currentRoute()).toHaveTextContent(/^POP: \/channels\/@me$/));
    expect(stackScreens()).toEqual([]);
  });

  it('restores the stack for each Back and Forward entry, even with the same URL', async () => {
    const rootPath = '/channels/@me';
    const chatPath = `${rootPath}/a`;
    window.history.replaceState({ idx: 0 }, '', rootPath);
    render(<BrowserRouter><MobileShell /><RouteStatus /><OpenChats /></BrowserRouter>);

    const expectEntry = (path: string, screens: string[], navigationType: 'POP' | 'PUSH') => {
      expect(window.location.pathname).toBe(path);
      expect(currentRoute().textContent).toBe(`${navigationType}: ${path}`);
      expect(stackScreens()).toEqual(screens);
    };
    expectEntry(rootPath, [], 'POP');
    fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
    expectEntry(chatPath, ['channel-chat'], 'PUSH');
    act(() => useUIStore.getState().pushMobileScreen('voice-full'));
    // The overlay pushes native history without changing the Router's location.
    expectEntry(chatPath, ['channel-chat', 'voice-full'], 'PUSH');

    window.history.back();
    await waitFor(() => expectEntry(chatPath, ['channel-chat'], 'POP'));
    window.history.forward();
    await waitFor(() => expectEntry(chatPath, ['channel-chat', 'voice-full'], 'POP'));
    window.history.back();
    await waitFor(() => expectEntry(chatPath, ['channel-chat'], 'POP'));
    window.history.back();
    await waitFor(() => expectEntry(rootPath, [], 'POP'));
    window.history.forward();
    await waitFor(() => expectEntry(chatPath, ['channel-chat'], 'POP'));

    act(closeTop); // Restored chats retain ownership of their history entry.
    await waitFor(() => expectEntry(rootPath, [], 'POP'));
    window.history.go(2); // Jump straight to an overlay on a different URL.
    await waitFor(() => expectEntry(chatPath, ['channel-chat', 'voice-full'], 'POP'));
  });

  it('restores the You tab when stepping back from DMs after Spaces -> You -> DMs', async () => {
    window.history.replaceState({ idx: 0 }, '', '/channels/space-1');
    render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
    expect(useUIStore.getState().mobileScreen).toBe('spaces');

    fireEvent.click(screen.getByRole('button', { name: 'You' }));
    expect(useUIStore.getState().mobileScreen).toBe('you');
    expect(currentRoute()).toHaveTextContent('POP: /channels/space-1');

    fireEvent.click(screen.getByRole('button', { name: 'DMs' }));
    expect(useUIStore.getState().mobileScreen).toBe('dms');
    expect(currentRoute()).toHaveTextContent('PUSH: /channels/@me');

    window.history.back();
    await waitFor(() => expect(currentRoute()).toHaveTextContent('POP: /channels/space-1'));
    expect(useUIStore.getState().mobileScreen).toBe('you');
    expect(stackScreens()).toEqual([]);
  });

  it('keeps overlay history keys unique even when history already holds mobile-1', async () => {
    window.history.replaceState({ idx: 0 }, '', '/channels/@me');
    window.history.pushState({ idx: 1, key: 'mobile-1', mobileScreen: 'settings' }, '', '/channels/@me');
    render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
    act(() => useUIStore.getState().pushMobileScreen('voice-full'));
    expect(window.history.state.key).not.toBe('mobile-1');
    expect(stackScreens()).toEqual(['voice-full']);

    window.history.back();
    await waitFor(() => expect(window.history.state.key).toBe('mobile-1'));
    expect(stackScreens()).toEqual([]);
  });

  it('pops cleanly without duplicate root entry when opening a chat from a trailing-slash root URL', async () => {
    window.history.replaceState({ idx: 0 }, '', '/channels/older-space');
    window.history.pushState({ idx: 1 }, '', '/channels/@me/');
    render(<BrowserRouter><MobileShell /><RouteStatus /><OpenChats /></BrowserRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
    expect(currentRoute()).toHaveTextContent('PUSH: /channels/@me/a');

    act(closeTop);
    await waitFor(() => expect(currentRoute()).toHaveTextContent(/^POP: \/channels\/@me\/$/));
    expect(stackScreens()).toEqual([]);
  });

  it('keeps channel-chat visible when stepping back across an unrecorded same-URL overlay after reload', async () => {
    window.history.replaceState({ idx: 0, key: 'k-root' }, '', '/channels/@me');
    window.history.pushState({ idx: 1, key: 'k-chat' }, '', '/channels/@me/a');
    window.history.pushState({ idx: 2, key: 'k-overlay', mobileScreen: 'voice-full' }, '', '/channels/@me/a');
    render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
    expect(stackScreens()).toEqual(['channel-chat']);

    window.history.back();
    await waitFor(() => expect(window.history.state.key).toBe('k-chat'));
    expect(currentRoute()).toHaveTextContent('POP: /channels/@me/a');
    expect(stackScreens()).toEqual(['channel-chat']);
  });

  it.each(['/channels/space/channel', '/channels/@me/dm'])('replaces %s after the last in-app pop', (path) => {
    render(<MemoryRouter initialEntries={[path]}><MobileShell /><RouteStatus /></MemoryRouter>);
    expect(screen.getByLabelText('Current route')).toHaveTextContent(`POP: ${path}`);
    act(() => useUIStore.getState().pushMobileScreen('settings', undefined, { skipHistory: true }));
    act(() => useUIStore.getState().popMobileScreen());
    expect(screen.getByLabelText('Current route')).toHaveTextContent(`POP: ${path}`);
    fireEvent.click(screen.getByRole('button', { name: 'Close chat' }));
    expect(screen.getByLabelText('Current route')).toHaveTextContent(`REPLACE: ${path.slice(0, path.lastIndexOf('/'))}`);
    expect(useUIStore.getState().mobileStack).toEqual([]);
  });

  it('lets browser Back reach the prior route without replacing it', async () => {
    window.history.replaceState({ idx: 0 }, '', '/channels/@me');
    window.history.pushState({ idx: 1, key: 'deep-linked-dm' }, '', '/channels/@me/dm');
    render(<BrowserRouter><MobileShell /><RouteStatus /></BrowserRouter>);
    expect(useUIStore.getState().mobileStack).toHaveLength(1);
    window.history.back();
    await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent(/^POP: \/channels\/@me$/));
    expect(useUIStore.getState().mobileStack).toEqual([]);
  });

  it('fits a panned visual viewport when the keyboard opens and restores the shell on close', () => {
    const renderShell = () => <MemoryRouter><MobileShell /></MemoryRouter>;
    const { container, rerender } = render(renderShell());
    const shell = container.firstElementChild as HTMLElement;
    expect(shell.style.paddingTop).toBe('var(--safe-top)');
    expect(shell.style.height).toContain('--app-dvh');
    expect(shell.style.transform).toBe('');

    vi.mocked(useVisualViewportInset).mockReturnValue({
      ...closedViewport, keyboardOpen: true, height: 422, offsetTop: 54,
    });
    rerender(renderShell());
    expect(shell.style.height).toBe('422px');
    expect(shell.style.transform).toBe('translateY(54px)');
    expect(shell.style.paddingTop).toBe('var(--safe-top)');

    vi.mocked(useVisualViewportInset).mockReturnValue({ ...closedViewport, offsetTop: 54 });
    rerender(renderShell());
    expect(shell.style.height).toContain('--app-dvh');
    expect(shell.style.transform).toBe('');
  });
});
