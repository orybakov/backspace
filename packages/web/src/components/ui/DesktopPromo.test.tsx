import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DesktopPromo } from './DesktopPromo';
import { RELEASE_ID } from './WhatsNew';

const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock('../../stores/authStore', () => ({
  useAuthStore: (select: (state: { user: unknown }) => unknown) => select(auth),
}));

const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

function setUserAgent(ua: string): void {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true });
}

function renderAndWait(): void {
  render(<DesktopPromo />);
  act(() => { vi.advanceTimersByTime(20_000); });
}

describe('DesktopPromo', () => {
  const originalUa = window.navigator.userAgent;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    localStorage.setItem('backspace.seenRelease', RELEASE_ID);
    setUserAgent(WINDOWS_UA);
    auth.user = { id: 'u1' };
  });

  afterEach(() => {
    vi.useRealTimers();
    setUserAgent(originalUa);
    auth.user = null;
    delete (window as { backspace?: unknown }).backspace;
  });

  it('shows after the delay in a desktop browser and links to the download page', () => {
    render(<DesktopPromo />);
    expect(screen.queryByRole('region')).toBeNull();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(screen.getByRole('link').getAttribute('href')).toBe('/download');
  });

  it('stays hidden while the What\'s new card is unread, then follows it', () => {
    localStorage.removeItem('backspace.seenRelease');
    renderAndWait();
    expect(screen.queryByRole('region')).toBeNull();
    localStorage.setItem('backspace.seenRelease', RELEASE_ID);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(screen.getByRole('region')).toBeTruthy();
  });

  it('does not show inside the desktop app', () => {
    (window as { backspace?: unknown }).backspace = { platform: 'win32' };
    renderAndWait();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('does not show on a phone', () => {
    setUserAgent(IPHONE_UA);
    renderAndWait();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('"Not now" snoozes it', () => {
    renderAndWait();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByRole('region')).toBeNull();
    expect(Number(localStorage.getItem('backspace.desktopPromo'))).toBeGreaterThan(Date.now());
  });

  it('a download click hides it for good', () => {
    renderAndWait();
    fireEvent.click(screen.getByRole('link'));
    expect(localStorage.getItem('backspace.desktopPromo')).toBe('done');
  });
});
