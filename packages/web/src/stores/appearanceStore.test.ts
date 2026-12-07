import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DEFAULT_APPEARANCE, normalizeAppearance, useAppearanceStore } from './appearanceStore';

beforeEach(() => { localStorage.clear(); useAppearanceStore.setState({ ...DEFAULT_APPEARANCE, storageAvailable: true }); });
afterEach(() => vi.restoreAllMocks());

describe('appearance preferences', () => {
  it.each([undefined, null, 1, 'css', [], {}])('defaults safely for %j', value => {
    expect(normalizeAppearance(value)).toEqual(DEFAULT_APPEARANCE);
  });
  it('rejects arbitrary CSS and malformed preference values', () => {
    expect(normalizeAppearance({ theme: 'url(evil)', accent: 'red; background:url(evil)', density: 'tiny', animations: 'false', seasonal: 'no' }))
      .toEqual(DEFAULT_APPEARANCE);
  });
  it('keeps valid data and normalizes hex without restoring methods', () => {
    expect(normalizeAppearance({ theme: 'cyberpunk', accent: '#AABBCC', density: 'compact', animations: false, update: 'bad' }))
      .toEqual({ theme: 'cyberpunk', accent: '#aabbcc', density: 'compact', animations: false, seasonal: true });
  });
  it('persists and rehydrates all options, but no account data or functions', async () => {
    useAppearanceStore.getState().update({ theme: 'oled', accent: '#167f94', density: 'compact', animations: false, seasonal: false });
    const saved = localStorage.getItem('backspace-appearance')!;
    expect(JSON.parse(saved)).toEqual({ state: { theme: 'oled', accent: '#167f94', density: 'compact', animations: false, seasonal: false }, version: 1 });
    useAppearanceStore.setState(DEFAULT_APPEARANCE);
    localStorage.setItem('backspace-appearance', saved);
    await useAppearanceStore.persist.rehydrate();
    expect(useAppearanceStore.getState()).toMatchObject(JSON.parse(saved).state);
    expect(typeof useAppearanceStore.getState().reset).toBe('function');
  });
  it('restores defaults from old malformed fields and corrupt JSON', async () => {
    localStorage.setItem('backspace-appearance', JSON.stringify({ state: { theme: 'evil', accent: '<script>' }, version: 0 }));
    await useAppearanceStore.persist.rehydrate();
    expect(useAppearanceStore.getState()).toMatchObject(DEFAULT_APPEARANCE);
    localStorage.setItem('backspace-appearance', '{broken');
    await expect(useAppearanceStore.persist.rehydrate()).resolves.toBeUndefined();
    expect(useAppearanceStore.getState()).toMatchObject(DEFAULT_APPEARANCE);
  });
  it('reports blocked storage without breaking live updates or looping', async () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    useAppearanceStore.getState().update({ theme: 'oled' });
    await Promise.resolve(); await Promise.resolve();
    expect(useAppearanceStore.getState()).toMatchObject({ theme: 'oled', storageAvailable: false });
  });
  it('reset clears every Studio override and persists the default', () => {
    useAppearanceStore.getState().update({ theme: 'cyberpunk', accent: '#ff0000', density: 'compact', animations: false });
    useAppearanceStore.getState().reset();
    expect(useAppearanceStore.getState()).toMatchObject(DEFAULT_APPEARANCE);
    expect(JSON.parse(localStorage.getItem('backspace-appearance')!).state).toEqual(DEFAULT_APPEARANCE);
  });
});
