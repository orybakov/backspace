import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNewFeature } from './NewBadge';

describe('useNewFeature', () => {
  beforeEach(() => localStorage.clear());

  it('is new until marked, and stays seen on the next mount', () => {
    const first = renderHook(() => useNewFeature('soundboard'));
    expect(first.result.current[0]).toBe(true);
    act(() => first.result.current[1]());
    expect(first.result.current[0]).toBe(false);
    expect(renderHook(() => useNewFeature('soundboard')).result.current[0]).toBe(false);
  });

  it('tracks each feature separately and survives a corrupt store', () => {
    localStorage.setItem('backspace.seenFeatures', '{oops');
    const { result } = renderHook(() => useNewFeature('desktop-download'));
    act(() => result.current[1]());
    expect(JSON.parse(localStorage.getItem('backspace.seenFeatures')!)).toEqual(['desktop-download']);
    expect(renderHook(() => useNewFeature('soundboard')).result.current[0]).toBe(true);
  });
});
