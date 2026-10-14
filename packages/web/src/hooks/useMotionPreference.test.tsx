import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useMotionPreference } from './useMotionPreference';
import { useAppearanceStore } from '../stores/appearanceStore';

beforeEach(() => useAppearanceStore.getState().reset());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('live motion policy', () => {
  it('responds to device and OS changes and removes the listener', () => {
    let listener: ((event: MediaQueryListEvent) => void) | undefined;
    const removeEventListener = vi.fn();
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      addEventListener: (_name: string, callback: (event: MediaQueryListEvent) => void) => { listener = callback; },
      removeEventListener,
    })));
    const { result, unmount } = renderHook(() => useMotionPreference());
    expect(result.current).toBe(false);
    act(() => useAppearanceStore.getState().update({ animations: false }));
    expect(result.current).toBe(true);
    act(() => useAppearanceStore.getState().update({ animations: true }));
    expect(result.current).toBe(false);
    act(() => listener?.({ matches: true } as MediaQueryListEvent));
    expect(result.current).toBe(true);
    // Explicit on cannot override the OS preference.
    act(() => useAppearanceStore.getState().update({ animations: true }));
    expect(result.current).toBe(true);
    act(() => listener?.({ matches: false } as MediaQueryListEvent));
    expect(result.current).toBe(false);
    unmount();
    expect(removeEventListener).toHaveBeenCalledWith('change', listener);
  });
  it('works when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useMotionPreference());
    expect(result.current).toBe(false);
    act(() => useAppearanceStore.getState().update({ animations: false }));
    expect(result.current).toBe(true);
  });
});
