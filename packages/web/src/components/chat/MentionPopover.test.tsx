import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@backspace/shared';
import type { ChannelUser } from '../../utils/channelUser';

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }),
  },
}));

import { useUIStore } from '../../stores/uiStore';
import { MentionPopover } from './MentionPopover';

function makeUser(id: string, username: string, displayName: string | null): User {
  return {
    id, username, displayName, avatar: null, banner: null, accentColor: null, avatarColor: null,
    bio: null, status: 'online', customStatus: null, isAdmin: false, createdAt: 1,
    homeInstance: null, homeUserId: null, replicatedInstances: [],
  };
}

function candidate(user: User): ChannelUser {
  return { userId: user.id, user, member: null, nameColor: null };
}

function renderPopover(users: User[]): void {
  const anchor = createRef<HTMLElement>();
  render(
    <div className="visual-composer">
      <MentionPopover candidates={users.map(candidate)} selectedIndex={0} onSelect={() => {}} anchorRef={anchor} />
      <span ref={anchor} />
    </div>,
  );
}

// jsdom does not implement scrollIntoView; the popover scrolls its selection.
Element.prototype.scrollIntoView = vi.fn();

afterEach(() => {
  useUIStore.setState({ isMobile: false });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the mobile sheet above the live composer as it grows and the keyboard moves it', () => {
  useUIStore.setState({ isMobile: true });
  vi.stubGlobal('innerHeight', 800);
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  vi.stubGlobal('visualViewport', viewport);
  let resizeComposer: ResizeObserverCallback | undefined;
  const observe = vi.fn();
  const disconnect = vi.fn();
  class TestResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resizeComposer = callback;
    }
    observe = observe;
    disconnect = disconnect;
  }
  vi.stubGlobal('ResizeObserver', TestResizeObserver);

  let composerTop = 740;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.classList.contains('visual-composer')
      ? DOMRect.fromRect({ y: composerTop })
      : DOMRect.fromRect();
  });

  const anchor = createRef<HTMLElement>();
  const { getByTestId, unmount } = render(
    <div data-testid="chat-region">
      <div className="visual-composer" data-testid="composer">
        <MentionPopover candidates={[candidate(makeUser('mira', 'mira', null))]} selectedIndex={0} onSelect={() => {}} anchorRef={anchor} />
        <span ref={anchor} />
      </div>
    </div>,
  );
  const sheet = screen.getByText('mira').closest<HTMLElement>('.glass-modal');
  expect(sheet).toHaveStyle({
    bottom: '66px',
    maxHeight: 'min(240px, calc(100 * var(--app-vh) - 66px - 0px - var(--safe-top)))',
  });
  expect(observe).toHaveBeenCalledWith(getByTestId('composer'));
  expect(observe).toHaveBeenCalledWith(getByTestId('chat-region'));

  // Extra composer content grows upwards while the viewport stays unchanged.
  composerTop = 644;
  act(() => resizeComposer?.([], {} as ResizeObserver));
  expect(sheet).toHaveStyle({ bottom: '162px' });

  // A keyboard leaves the layout viewport unchanged but moves the composer up.
  composerTop = 420;
  viewport.height = 560;
  act(() => viewport.dispatchEvent(new Event('resize')));
  expect(sheet).toHaveStyle({ bottom: '386px' });

  // Standalone browsers can instead resize the layout viewport itself.
  window.innerHeight = 560;
  act(() => window.dispatchEvent(new Event('resize')));
  expect(sheet).toHaveStyle({ bottom: '146px' });

  unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});

it.each([
  { height: 500, focused: true, bottom: 'calc(300px + 64px)' },
  { height: 800, focused: true, bottom: '68px' },
  { height: 800, focused: false, bottom: 'calc(var(--safe-bottom) + 68px)' },
])('uses the visual viewport fallback without a composer ($height px, focused: $focused)', ({ height, focused, bottom }) => {
  useUIStore.setState({ isMobile: true });
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 }));
  const { getByRole } = render(<textarea />);
  if (focused) getByRole('textbox').focus();
  render(<MentionPopover candidates={[candidate(makeUser('mira', 'mira', null))]} selectedIndex={0} onSelect={() => {}} anchorRef={createRef<HTMLElement>()} />);

  const name = screen.getByText('mira');
  expect(name).toBeVisible();
  expect(name.closest('.glass-modal')).toHaveStyle({ bottom });
});

it('measures the mobile composer without ResizeObserver', () => {
  useUIStore.setState({ isMobile: true });
  vi.stubGlobal('ResizeObserver', undefined);
  vi.stubGlobal('innerHeight', 800);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ y: 740 }));
  renderPopover([makeUser('mira', 'mira', null)]);
  expect(screen.getByText('mira').closest('.glass-modal')).toHaveStyle({ bottom: '66px' });
});

describe.each([
  ['desktop', false],
  ['mobile', true],
])('MentionPopover rows (%s)', (_label, mobile) => {
  it('keeps the display name whole and lets the username truncate first', () => {
    useUIStore.setState({ isMobile: mobile });
    renderPopover([makeUser('quinn', '1234567890123456789@friend.example', 'Quinn')]);

    const name = screen.getByText('Quinn');
    const username = screen.getByText('@1234567890123456789@friend.example');
    // The name gives up no width while the username has any; it truncates
    // itself only when it alone is wider than the row.
    expect(name).toHaveClass('shrink-0', 'max-w-full', 'truncate');
    expect(username).toHaveClass('min-w-0', 'truncate');
    expect(username).not.toHaveClass('shrink-0');
    // The gap is padding inside the username's clipping box, not a flex gap
    // or margin, so a username squeezed to nothing leaves no gap behind.
    expect(username.parentElement).toHaveClass('min-w-0', 'overflow-hidden');
    expect(name.parentElement?.className).not.toMatch(/\bgap-/);
  });

  it('names a user without a display name by the base of the username and shows the full username beside it', () => {
    useUIStore.setState({ isMobile: mobile });
    renderPopover([makeUser('zed', 'zed@orbit.example', null)]);

    expect(screen.getByText('zed')).toBeInTheDocument();
    expect(screen.getByText('@zed@orbit.example')).toBeInTheDocument();
  });

  it('shows no second line for a local user without a display name', () => {
    useUIStore.setState({ isMobile: mobile });
    renderPopover([makeUser('mira', 'mira', null)]);

    expect(screen.getByText('mira')).toBeInTheDocument();
    expect(screen.queryByText('@mira')).toBeNull();
  });
});
