import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessibleAccent, readableAccent, applyAppearance, initializeAppearance, isMotionReduced } from './appearance';
import { DEFAULT_APPEARANCE, useAppearanceStore } from '../stores/appearanceStore';

beforeEach(() => { document.documentElement.removeAttribute('style'); useAppearanceStore.getState().reset(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('appearance runtime', () => {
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
