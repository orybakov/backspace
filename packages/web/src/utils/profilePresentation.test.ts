import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_STYLE, encodeProfileStyle, decodeProfileStyle, isProfileStyle, sameProfileStyle, readCardStyle, isCosmetics, readCosmetics, sameCardStyle, mergeCosmetics } from '@backspace/shared';
import { profilePresentation, nameStyleProps } from './profilePresentation';
import { useShopStore } from '../stores/shopStore';
import type { CatalogItem } from '@backspace/shared';

afterEach(() => useShopStore.getState().reset());

const preset = { ...DEFAULT_PROFILE_STYLE, background: 'aurora', frame: 'halo' } as const;
describe('bounded Profile Studio contract', () => {
  it('roundtrips detached canonical presets and collapses default to null', () => {
    const encoded = encodeProfileStyle(preset);
    expect(decodeProfileStyle(encoded)).toEqual(preset);
    expect(decodeProfileStyle(preset)).not.toBe(preset);
    expect(encodeProfileStyle(DEFAULT_PROFILE_STYLE)).toBeNull();
    expect(sameProfileStyle(DEFAULT_PROFILE_STYLE, undefined)).toBe(true);
    expect(sameProfileStyle(preset, null)).toBe(false);
  });
  it.each([
    null, undefined, [], {}, '{', 'x'.repeat(513),
    { ...preset, version: 2 }, { ...preset, background: 'url(javascript:alert(1))' },
    { ...preset, css: 'position:fixed' }, { ...preset, name: { html: '<script/>' } },
    { ...preset, frame: '<svg onload=alert(1)>' }, { ...preset, decoration: 'foreignObject' },
  ])('rejects untrusted shape/value %j and renders harmless defaults', (input) => {
    expect(isProfileStyle(input)).toBe(false);
    expect(decodeProfileStyle(input)).toBeNull();
    const presentation = profilePresentation({ profileStyle: input as typeof preset, accentColor: 'url(x)' });
    expect(presentation.className).toContain('profile-bg-default');
    expect(JSON.stringify(presentation)).not.toContain('url(');
  });
  it('keeps application-owned classes, gradient and readable accent only', () => {
    const presentation = profilePresentation({ profileStyle: preset, accentColor: '#000000' });
    expect(presentation.frame).toBe('halo');
    expect(presentation.style.background).toContain('linear-gradient');
    expect(presentation.style['--profile-accent' as keyof typeof presentation.style]).not.toBe('rgb(0 0 0)');
    expect(profilePresentation({ profileStyle: null, accentColor: null }).style.background).toBeUndefined();
  });
});

describe('own card style inside cosmetics', () => {
  it('keeps valid card fields, drops defaults and anything unsafe', () => {
    expect(readCardStyle({ cardFrom: '#5865f2', cardTo: '#1e1f22', font: 'pixel', nameFx: 'neon' }))
      .toEqual({ cardFrom: '#5865f2', cardTo: '#1e1f22', font: 'pixel', nameFx: 'neon' });
    expect(readCardStyle({ cardFrom: 'red', cardTo: '#FFFFFF', font: 'default', nameFx: 'none' })).toEqual({});
    expect(readCardStyle({ cardFrom: 'url(x)', font: 'comic', nameFx: '<b>' })).toEqual({});
    expect(isCosmetics({ cardFrom: '#000000', font: 'serif' })).toBe(true);
    expect(isCosmetics({ cardFrom: '#000000; background:url(x)' })).toBe(false);
    expect(isCosmetics({ font: 'default' })).toBe(false);
    expect(readCosmetics({ frame: 'pine-garland', sound: 'bell', cardFrom: '#123456', bogus: 1 }))
      .toEqual({ frame: 'pine-garland', sound: 'bell', cardFrom: '#123456' });
    expect(sameCardStyle({ font: 'serif', frame: 'pine-garland' }, { font: 'serif' })).toBe(true);
  });
  it('paints the card from both colours darkened for white text, and applies font and effect', () => {
    const presentation = profilePresentation({ profileStyle: preset, accentColor: null, cosmetics: { cardFrom: '#ffffff', cardTo: '#ffff00', font: 'hand', nameFx: 'shimmer' } });
    expect(presentation.className).toContain('profile-card-themed');
    expect(presentation.className).toContain('profile-font-hand');
    expect(presentation.className).toContain('profile-fx-shimmer');
    expect(presentation.className).not.toContain('profile-name-');
    expect(presentation.style.background).toMatch(/^linear-gradient\(180deg, rgb\(/);
    expect(presentation.style.background).not.toContain('rgb(255 255 255)');
    expect(presentation.banner).toContain('linear-gradient');
  });
  it('lets the own name effect replace a collection name item', () => {
    const presentation = profilePresentation({ profileStyle: null, accentColor: null, cosmetics: { name: 'molten-core', font: 'serif', nameFx: 'neon' } });
    expect(presentation.className).toContain('profile-font-serif');
    expect(presentation.className).toContain('profile-fx-neon');
    expect(presentation.className).not.toContain('cosmetic-name');
    expect(profilePresentation({ profileStyle: null, accentColor: null, cosmetics: { name: 'molten-core' } }).className).toContain('cosmetic-name');
    expect(profilePresentation({ profileStyle: null, accentColor: null, cosmetics: { cardFrom: '#123456' } }).className).not.toContain('profile-card-themed');
  });
});

describe('dynamic catalog presentation', () => {
  const items: CatalogItem[] = [
    { key: 'effect:rainbow-drift', id: 'rainbow-drift', slot: 'effect', collectionTheme: 'rainbow', collectionTitle: 'Rainbow', tier: 'standard', availability: 'free', renderSpec: { effectMode: 'particles' } },
    { key: 'plate:rainbow-sky', id: 'rainbow-sky', slot: 'plate', collectionTheme: 'rainbow', collectionTitle: 'Rainbow', tier: 'standard', availability: 'free', renderSpec: { backdropMode: 'full_card' } },
    { key: 'name:rainbow-ink', id: 'rainbow-ink', slot: 'name', collectionTheme: 'rainbow', collectionTitle: 'Rainbow', tier: 'collector', availability: 'free', renderSpec: { nameColorHex: '#abc123' } },
  ];
  const user = { profileStyle: null, accentColor: null, cosmetics: { effect: 'rainbow-drift', plate: 'rainbow-sky', name: 'rainbow-ink' } };
  it('re-resolves previously unknown equipped IDs after a catalog refresh', () => {
    expect(profilePresentation(user).className).not.toContain('cosmetic-effect');
    expect(nameStyleProps(user)['data-cosmetic-name']).toBeUndefined();
    useShopStore.setState({ items });
    expect(profilePresentation(user).className).toContain('cosmetic-effect rainbow-effect premium-effect');
    expect(profilePresentation(user).className).toContain('cosmetic-plate rainbow-plate premium-plate');
    expect(profilePresentation(user).className).toContain('cosmetic-name rainbow-name premium-name');
    expect(nameStyleProps(user)['data-cosmetic-name']).toBe('rainbow-ink');
  });
  it('honours explicit standard render modes even for collector items', () => {
    useShopStore.setState({ items: items.map(item => ({ ...item, tier: 'collector' as const, renderSpec: { backdropMode: 'standard', effectMode: 'overlay' } })) });
    const presentation = profilePresentation(user);
    expect(presentation.className).toContain('rainbow-effect');
    expect(presentation.className).toContain('rainbow-plate');
    expect(presentation.className).not.toContain('premium-effect');
    expect(presentation.className).not.toContain('premium-plate');
  });
  it('preserves bundled collector classes when render modes are not provided', () => {
    const presentation = profilePresentation({ profileStyle: null, accentColor: null, cosmetics: { effect: 'midnight-snow', plate: 'frost-panorama', frame: 'pine-garland', name: 'winter-gold' } });
    for (const slot of ['effect', 'plate', 'frame', 'name']) {
      expect(presentation.className).toContain(`cosmetic-${slot} midnight-${slot} premium-${slot}`);
    }
  });
});

describe('mergeCosmetics', () => {
  it('keeps card fields when an update does not mention them (old clients, Collectibles)', () => {
    expect(mergeCosmetics({ frame: 'pine-garland', cardFrom: '#111111', cardTo: '#222222', font: 'serif' }, { frame: 'observatory' }))
      .toEqual({ frame: 'observatory', cardFrom: '#111111', cardTo: '#222222', font: 'serif' });
    expect(mergeCosmetics({ cardFrom: '#111111', cardTo: '#222222' }, null)).toEqual({ cardFrom: '#111111', cardTo: '#222222' });
  });
  it('merges card fields per key and clears with null', () => {
    expect(mergeCosmetics({ frame: 'pine-garland', cardFrom: '#111111', cardTo: '#222222', font: 'serif' }, { frame: 'pine-garland', font: null, nameFx: 'neon' }))
      .toEqual({ frame: 'pine-garland', cardFrom: '#111111', cardTo: '#222222', nameFx: 'neon' });
    expect(isCosmetics({ font: null, cardFrom: null })).toBe(true);
    expect(isCosmetics({ frame: null })).toBe(false);
  });
});

describe('nameStyleProps', () => {
  it('carries the own font and effect into list rows', () => {
    const props = nameStyleProps({ accentColor: '#ff0000', cosmetics: { name: 'molten-core', font: 'pixel', nameFx: 'gradient' } });
    expect(props).toMatchObject({ 'data-name-font': 'pixel', 'data-name-fx': 'gradient', 'data-cosmetic-name': undefined });
    expect(props.style).toHaveProperty('--profile-accent');
  });
  it('lets the own effect win over a role colour, and a role colour over a collection name', () => {
    const role = { color: '#ff0000' };
    expect(nameStyleProps({ accentColor: null, cosmetics: { name: 'molten-core' } })['data-cosmetic-name']).toBe('molten-core');
    expect(nameStyleProps({ accentColor: null, cosmetics: { name: 'molten-core', font: 'serif' } }, role))
      .toMatchObject({ 'data-name-font': 'serif', 'data-name-fx': undefined, 'data-cosmetic-name': undefined, style: role });
    const own = nameStyleProps({ accentColor: null, cosmetics: { name: 'molten-core', font: 'serif', nameFx: 'neon' } }, role);
    expect(own['data-name-fx']).toBe('neon');
    expect(own.style).not.toHaveProperty('color');
  });
});
