import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useVisualViewportInset } from './useVisualViewportInset';

afterEach(() => vi.unstubAllGlobals());

it('detects a late keyboard resize even when Safari sends no viewport event', () => {
  vi.useFakeTimers();
  const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('visualViewport', vv);
  const input = document.body.appendChild(document.createElement('textarea'));
  const { result, unmount } = renderHook(useVisualViewportInset);
  try {
    act(() => { input.focus(); vi.advanceTimersByTime(250); });
    expect(result.current.keyboardOpen).toBe(false);
    vv.height = 500;
    act(() => vi.advanceTimersByTime(40));
    expect(result.current).toMatchObject({ textInputFocused: true, keyboardOpen: true, value: '300px' });
  } finally {
    unmount();
    input.remove();
    vi.useRealTimers();
  }
});

it('distinguishes a pinch-zoom from keyboard occlusion with a focused input', async () => {
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 480, offsetTop: 42, scale: 1.5 }));
  const input = document.body.appendChild(document.createElement('textarea'));
  const { result, unmount } = renderHook(useVisualViewportInset);
  try {
    expect(result.current).toMatchObject({ keyboardOpen: false, value: 'var(--safe-bottom)' });
    act(() => input.focus());
    await waitFor(() => expect(result.current).toMatchObject({ keyboardOpen: true, offsetTop: 42, value: '278px' }));
  } finally {
    unmount();
    input.remove();
  }
});

it('tracks the visible region as Safari pans an open keyboard and then closes it', async () => {
  const vv = Object.assign(new EventTarget(), { height: 480, offsetTop: 0 });
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('visualViewport', vv);
  const { result } = renderHook(useVisualViewportInset);
  expect(result.current).toMatchObject({ height: 480, offsetTop: 0, keyboardOpen: true, value: '320px' });

  act(() => {
    vv.offsetTop = 42;
    vv.dispatchEvent(new Event('scroll'));
  });
  await waitFor(() => expect(result.current).toMatchObject({ offsetTop: 42, value: '278px' }));

  act(() => {
    Object.assign(vv, { offsetTop: 0, height: 800 });
    vv.dispatchEvent(new Event('resize'));
  });
  await waitFor(() => expect(result.current).toMatchObject({
    height: 800, offsetTop: 0, keyboardOpen: false, value: 'var(--safe-bottom)',
  }));
});
