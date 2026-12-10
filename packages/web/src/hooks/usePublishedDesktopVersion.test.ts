import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { usePublishedDesktopVersion } from './usePublishedDesktopVersion';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('usePublishedDesktopVersion', () => {
  it('parses the published version', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('version: 1.12.1\nfiles:\n')));
    const { result } = renderHook(usePublishedDesktopVersion);
    expect(result.current).toBeUndefined();
    await waitFor(() => expect(result.current).toBe('1.12.1'));
  });

  it('returns null on HTTP 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
    const { result } = renderHook(usePublishedDesktopVersion);
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('returns null on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network error')));
    const { result } = renderHook(usePublishedDesktopVersion);
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('aborts a stalled request after 5000 ms and returns null', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(usePublishedDesktopVersion);
    const signal = fetchMock.mock.calls[0][1].signal;
    await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
    expect(result.current).toBeUndefined();
    expect(signal?.aborted).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(result.current).toBeNull();
    expect(signal?.aborted).toBe(true);
  });

  it('aborts on unmount and clears the timeout', () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = renderHook(usePublishedDesktopVersion);
    const signal = fetchMock.mock.calls[0][1].signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
