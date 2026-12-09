import { describe, it, expect, beforeEach } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import { SETTINGS_FEATURES, TabNewBadge, markFeatureSeen, resetSeenFeaturesCache, useAnyNewFeature, useNewFeature } from './NewBadge';

describe('useNewFeature', () => {
  beforeEach(() => { localStorage.clear(); resetSeenFeaturesCache(); });

  it('is new until marked, and stays seen on the next mount', () => {
    const first = renderHook(() => useNewFeature('soundboard'));
    expect(first.result.current[0]).toBe(true);
    act(() => first.result.current[1]());
    expect(first.result.current[0]).toBe(false);
    resetSeenFeaturesCache();
    expect(renderHook(() => useNewFeature('soundboard')).result.current[0]).toBe(false);
  });

  it('tracks each feature separately and survives a corrupt store', () => {
    localStorage.setItem('backspace.seenFeatures', '{oops');
    const { result } = renderHook(() => useNewFeature('desktop-download'));
    act(() => result.current[1]());
    expect(JSON.parse(localStorage.getItem('backspace.seenFeatures')!)).toEqual(['desktop-download']);
    expect(renderHook(() => useNewFeature('soundboard')).result.current[0]).toBe(true);
  });

  it('the settings dot clears once every settings tab is opened, live', () => {
    const { result } = renderHook(() => useAnyNewFeature(SETTINGS_FEATURES));
    act(() => { markFeatureSeen('settings-collectibles'); markFeatureSeen('settings-account'); });
    expect(result.current).toBe(true);
    act(() => markFeatureSeen('settings-appearance'));
    expect(result.current).toBe(false);
  });

  it('tab pill shows only on tabs with new features', () => {
    render(<><TabNewBadge tab="collectibles" /><TabNewBadge tab="voice" /></>);
    expect(screen.getAllByText('New')).toHaveLength(1);
  });
});
