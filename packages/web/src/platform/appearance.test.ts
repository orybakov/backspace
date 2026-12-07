import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessibleAccent, readableAccent, applyAppearance, initializeAppearance, isMotionReduced, seasonalEvent } from './appearance';
import { DEFAULT_APPEARANCE, useAppearanceStore } from '../stores/appearanceStore';

beforeEach(() => { document.documentElement.removeAttribute('style'); useAppearanceStore.getState().reset(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('appearance runtime', () => {
  it('uses the release event for every saved palette and restores personal settings afterward', () => {
    const root = document.createElement('html');
    const prefs = { ...DEFAULT_APPEARANCE, theme: 'oled', accent: '#ce6683', animations: false, density: 'compact' } as const;
    applyAppearance(prefs, root);
    const savedAccent = root.style.getPropertyValue('--accent-primary');
    root.dataset.event = 'winter-lights';
    applyAppearance(prefs, root);
    expect(root.dataset).toMatchObject({ theme: 'winter-lights', animations: 'off', messageDensity: 'compact' });
    expect(root.style.getPropertyValue('--bg-chat')).toBe('');
    expect(root.style.getPropertyValue('--accent-primary')).toBe('');
    delete root.dataset.event;
    applyAppearance(prefs, root);
    expect(root.dataset.theme).toBe('oled');
    expect(root.style.getPropertyValue('--accent-primary')).toBe(savedAccent);
  });
  it('pauses the event decorations on this device and restores them when switched back on', () => {
    const root = document.createElement('html');
    root.dataset.event = 'winter-lights';
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'oled', seasonal: false }, root);
    expect(root.dataset.event).toBeUndefined();
    expect(root.dataset).toMatchObject({ eventPaused: 'winter-lights', theme: 'oled' });
    expect(seasonalEvent(root)).toBe('winter-lights');
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'oled', seasonal: true }, root);
    expect(root.dataset).toMatchObject({ event: 'winter-lights', theme: 'winter-lights' });
    expect(root.dataset.eventPaused).toBeUndefined();
  });
  it('changes shared tokens and root attributes immediately, including OLED black', () => {
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'oled', density: 'compact', animations: false });
    expect(document.documentElement.style.getPropertyValue('--bg-chat')).toBe('0 0 0');
    expect(document.documentElement.dataset).toMatchObject({ theme: 'oled', messageDensity: 'compact', animations: 'off' });
  });
  it('removes stale overrides when switching back to original Aether', () => {
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'cyberpunk', accent: '#00ffff' });
    applyAppearance(DEFAULT_APPEARANCE);
    for (const property of ['--bg-chat', '--text-secondary', '--accent-primary', '--accent-primary-hover', '--glass-bg']) {
      expect(document.documentElement.style.getPropertyValue(property)).toBe('');
    }
  });
  it.each(['#ffffff', '#000000', '#ff0000', '#00ffff', '#ffff00', '#7c6cf6'])('keeps custom %s white-text contrast >= 4.5', hex => {
    const channels = accessibleAccent(hex);
    const linear = channels.map(value => value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
    const luminance = linear[0]! * .2126 + linear[1]! * .7152 + linear[2]! * .0722;
    expect(1.05 / (luminance + .05)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['#000000', '#101010', '#ff0000', '#00ffff'])('keeps foreground %s readable on all dark themes', hex => {
    const channels = readableAccent(hex);
    const linear = channels.map(value => value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4);
    const foreground = linear[0]! * .2126 + linear[1]! * .7152 + linear[2]! * .0722;
    // Brightest structural surface across the three shipped themes (Aether elevated).
    const background = [37, 37, 48].map(value => ((value / 255 + .055) / 1.055) ** 2.4);
    const surface = background[0]! * .2126 + background[1]! * .7152 + background[2]! * .0722;
    expect((foreground + .05) / (surface + .05)).toBeGreaterThanOrEqual(4.5);
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'oled', accent: hex });
    expect(document.documentElement.style.getPropertyValue('--accent-primary-foreground')).toBe(channels.join(' '));
    applyAppearance(DEFAULT_APPEARANCE);
    expect(document.documentElement.style.getPropertyValue('--accent-primary-foreground')).toBe('');
  });
  it.each(['cyberpunk', 'oled'] as const)('keeps %s category metadata readable and restores original Aether tokens', theme => {
    applyAppearance({ ...DEFAULT_APPEARANCE, theme });
    const root = document.documentElement.style;
    const luminance = (value: string) => {
      const channels = value.split(' ').map(Number).map(channel => {
        const c = channel / 255;
        return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      });
      return channels[0]! * .2126 + channels[1]! * .7152 + channels[2]! * .0722;
    };
    const category = luminance(root.getPropertyValue('--text-category'));
    const surface = luminance(root.getPropertyValue('--bg-channel'));
    expect((category + .05) / (surface + .05)).toBeGreaterThanOrEqual(4.5);
    applyAppearance(DEFAULT_APPEARANCE);
    expect(root.getPropertyValue('--text-category')).toBe('');
    expect(root.getPropertyValue('--text-tertiary')).toBe('');
  });
  it('initializes before React, subscribes live and cleans up', () => {
    useAppearanceStore.getState().update({ theme: 'oled' });
    const stop = initializeAppearance();
    expect(document.documentElement.dataset.theme).toBe('oled');
    useAppearanceStore.getState().update({ theme: 'cyberpunk' });
    expect(document.documentElement.dataset.theme).toBe('cyberpunk');
    stop();
    useAppearanceStore.getState().reset();
    expect(document.documentElement.dataset.theme).toBe('cyberpunk');
  });
  it('rehydrates another tab without ever touching the server', () => {
    const stop = initializeAppearance();
    localStorage.setItem('backspace-appearance', JSON.stringify({ version: 1, state: { ...DEFAULT_APPEARANCE, theme: 'oled' } }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'backspace-appearance' }));
    expect(document.documentElement.dataset.theme).toBe('oled');
    stop();
  });
  it('respects both system reduced motion and explicit off', () => {
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal('matchMedia', matchMedia);
    expect(isMotionReduced()).toBe(true);
    matchMedia.mockReturnValue({ matches: false });
    expect(isMotionReduced()).toBe(false);
    useAppearanceStore.getState().update({ animations: false });
    expect(isMotionReduced()).toBe(true);
  });
});
