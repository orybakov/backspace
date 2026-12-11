import { render, act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS, type CatalogCollectionEntry, type CatalogItemEntry, type User } from '@backspace/shared';
import { useShopStore } from '../../stores/shopStore';
import { buildDynamicCosmeticCss, DynamicCosmeticStyles } from './DynamicCosmeticStyles';
import { profilePresentation, nameStyleProps } from '../../utils/profilePresentation';
import { resolveCosmeticTheme } from '../../utils/shopCatalog';
import { Avatar } from '../ui/Avatar';

const url = `/api/shop/assets/${'a'.repeat(64)}.webp`;
const collection: CatalogCollectionEntry = {
  theme: 'twilight', title: 'Twilight', tier: 'collector', availability: 'free', bundleItemKeys: [],
  items: { avatar: 'halo', plate: 'sky', frame: 'rim', effect: 'stars', name: 'dusk' },
  palette: { accent: '#aabbcc', gradientFrom: '#112233', gradientTo: '#334455', voiceRgb: '12 34 255' }, heroAssetUrl: url,
};
const item = (slot: CatalogItemEntry['slot'], id: string, renderSpec: CatalogItemEntry['renderSpec']): CatalogItemEntry => ({
  key: `${slot}:${id}`, slot, id, collectionTheme: collection.theme, collectionTitle: collection.title, tier: 'collector', availability: 'free', renderSpec,
});

afterEach(() => useShopStore.getState().reset());

describe('DynamicCosmeticStyles', () => {
  it('does not generate overrides for bundled cosmetics', () => {
    expect(buildDynamicCosmeticCss(COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS)).toBe('');
  });
  it('generates safe tokens for each slot and clamps numbers', () => {
    const css = buildDynamicCosmeticCss([collection], [
      item('avatar', 'halo', { assetUrl: url, smallAssetUrl: `https://cdn.example${url}`, ornamentInset: '-30.5%', ornamentFit: 2 }),
      item('plate', 'sky', { assetUrl: url }),
      item('frame', 'rim', { assetUrl: url, borderSlice: 1, borderWidthPx: 100 }),
      item('effect', 'stars', { assetUrl: url, effectMode: 'particles', driftSeconds: 999 }),
      item('name', 'dusk', { nameGradientStops: ['#112233', '#aabbcc'], nameMonoFont: true }),
    ]);
    expect(css).toContain('[data-voice-theme="twilight"]');
    expect(css).toContain('--voice-rgb: 12 34 255');
    expect(css).toContain('--ornament-fit: 1.2');
    expect(css).toContain('--ornament-inset: -30.5%');
    expect(css).toContain('https://cdn.example');
    expect(css).toContain('[data-plate="sky"]');
    expect(css).toContain('var(--cosmetic-frame) 8 / 80px stretch');
    expect(css).toContain('--cosmetic-particles:');
    expect(css).toContain('--cosmetic-drift-time: 180s');
    expect(css).toContain('--cosmetic-name: linear-gradient(100deg, #112233, #aabbcc)');
    expect(css).toContain('font-family: ui-monospace, monospace');
  });
  it('isolates same-slot items and gives collection poster aliases only to defaults', () => {
    const otherUrl = `/api/shop/assets/${'b'.repeat(64)}.png`;
    const items = [
      item('avatar', 'halo', { assetUrl: url }), item('avatar', 'halo-alt', { assetUrl: otherUrl }),
      item('frame', 'rim', { assetUrl: url }), item('frame', 'rim-alt', { assetUrl: otherUrl }),
    ];
    useShopStore.setState({ collections: [collection], items });
    const css = buildDynamicCosmeticCss([collection], items);
    expect(css).toContain(`[data-ornament="item:halo"], [data-collection="twilight"] .poster-avatar { --cosmetic-avatar: url("${url}")`);
    expect(css).toContain(`[data-ornament="item:halo-alt"] { --cosmetic-avatar: url("${otherUrl}")`);
    expect(css).toContain(`[class~="item:rim-frame"], [data-collection="twilight"] .poster-frame { --cosmetic-frame: url("${url}")`);
    expect(css).toContain(`[class~="item:rim-alt-frame"] { --cosmetic-frame: url("${otherUrl}")`);
    expect(css).not.toContain('[data-ornament="twilight"]');
    const { container } = render(<>{['halo', 'halo-alt'].map(avatar => <Avatar key={avatar} name="Test" user={{ cosmetics: { avatar } } as User} />)}</>);
    expect([...container.querySelectorAll('[data-ornament]')].map(node => node.getAttribute('data-ornament'))).toEqual(['item:halo', 'item:halo-alt']);
    for (const frame of ['rim', 'rim-alt']) {
      expect(profilePresentation({ cosmetics: { frame } }).className.split(' ')).toContain(`item:${frame}-frame`);
    }
    expect(resolveCosmeticTheme('frame', 'rim-alt')).toBe('twilight');
  });
  it('renders standalone items and custom items belonging to a bundled collection', () => {
    const items = [
      { ...item('name', 'solo', { nameColorHex: '#abcdef' }), collectionTheme: null, collectionTitle: null },
      { ...item('effect', 'solo', { assetUrl: url, effectMode: 'particles' }), collectionTheme: null, collectionTitle: null },
      { ...item('avatar', 'custom-midnight', { assetUrl: url }), collectionTheme: 'midnight' },
      { ...item('frame', 'custom-midnight', { assetUrl: url }), collectionTheme: 'midnight' },
    ];
    useShopStore.setState({ collections: COSMETIC_CATALOG_COLLECTIONS.slice(), items });
    const css = buildDynamicCosmeticCss(COSMETIC_CATALOG_COLLECTIONS, items);
    expect(css).toContain('[data-cosmetic-name="solo"]');
    expect(css).toContain('[class~="item:solo-effect"]');
    expect(css).toContain('[data-ornament="item:custom-midnight"]');
    expect(css).toContain('[class~="item:custom-midnight-frame"]');
    expect(css).not.toContain('[data-collection="midnight"]');
    expect(css).not.toContain('[data-ornament="midnight"]');
    const presentation = profilePresentation({ cosmetics: { name: 'solo', effect: 'solo', frame: 'custom-midnight' } });
    expect(presentation.className).toContain('item:solo-name');
    expect(presentation.className).toContain('item:solo-effect');
    expect(presentation.className).toContain('item:custom-midnight-frame');
    expect(presentation.className).not.toContain(' midnight-frame');
    expect(presentation.className).not.toContain('profile-name-default');
    expect(nameStyleProps({ cosmetics: { name: 'solo' } })['data-cosmetic-name']).toBe('solo');
    expect(resolveCosmeticTheme('name', 'solo')).toBeUndefined();
    expect(resolveCosmeticTheme('frame', 'custom-midnight')).toBe('midnight');
    const builtin = COSMETIC_CATALOG_COLLECTIONS.find(c => c.theme === 'midnight')!;
    const { container } = render(<Avatar name="Test" user={{ cosmetics: { avatar: builtin.items.avatar } } as User} />);
    expect(container.querySelector('[data-ornament="midnight"]')).not.toBeNull();
    expect(profilePresentation({ cosmetics: builtin.items }).className).toContain('cosmetic-frame midnight-frame premium-frame');
  });
  it('rejects malformed selectors, URLs, colors and other tokens', () => {
    const invalid = { ...collection, heroAssetUrl: 'data:image/png;base64,AAAA', palette: { accent: 'red', gradientFrom: '#123', gradientTo: '#345', voiceRgb: '256 0 0' } };
    const css = buildDynamicCosmeticCss([invalid, { ...collection, theme: 'bad theme' }], [
      item('avatar', 'halo', { assetUrl: '/wrong.png', glowHex: 'red', ornamentInset: 'auto', ornamentFit: Infinity }),
      item('name', 'dusk', { nameGradientStops: ['#112233', 'red'] }),
      item('frame', 'bad id', { assetUrl: url }),
    ]);
    for (const token of ['data:image', '256 0 0', 'bad theme', '/wrong.png', 'red', 'auto', 'Infinity', 'bad id']) expect(css).not.toContain(token);
  });
  it('renders archived equipment and voice palettes, without replacing active poster defaults', () => {
    const archivedAvatar = { ...item('avatar', 'halo', { assetUrl: url }), availability: 'archived' as const };
    const archivedName = { ...item('name', 'dusk', { nameColorHex: '#abcdef' }), availability: 'archived' as const };
    const archivedCollection = { ...collection, availability: 'archived' as const };
    const { container } = render(<><DynamicCosmeticStyles /><Avatar name="Test" user={{ cosmetics: { avatar: 'halo' } } as User} /></>);
    act(() => useShopStore.setState({ archivedCollections: [archivedCollection], archivedItems: [archivedAvatar, archivedName] }));
    let css = container.querySelector('style')?.textContent;
    expect(css).toContain('[data-voice-theme="twilight"] { --voice-rgb: 12 34 255');
    expect(css).toContain(`[data-ornament="item:halo"]`);
    expect(css).toContain(url);
    expect(css).toContain('[data-cosmetic-name="dusk"]');
    expect(container.querySelector('[data-ornament="item:halo"]')).not.toBeNull();
    expect(profilePresentation({ cosmetics: { name: 'dusk' } }).className).toContain('item:dusk-name');
    expect(nameStyleProps({ cosmetics: { name: 'dusk' } })['data-cosmetic-name']).toBe('dusk');
    act(() => useShopStore.setState({ collections: [{ ...collection, items: { ...collection.items, avatar: 'new-halo' } }], items: [item('avatar', 'new-halo', { assetUrl: url })] }));
    css = container.querySelector('style')?.textContent;
    expect(css).toContain('[data-ornament="item:new-halo"], [data-collection="twilight"] .poster-avatar');
    expect(css).toContain('[data-ornament="item:halo"] {');
    expect(css?.match(/\[data-voice-theme="twilight"\]/g)).toHaveLength(1);
    act(() => useShopStore.getState().reset());
    expect(container.querySelector('style')).toBeNull();
  });
  it('replaces the stylesheet on catalog updates and removes dynamic rules at reset', () => {
    const { container } = render(<DynamicCosmeticStyles />);
    expect(container.querySelector('style')).toBeNull();
    act(() => useShopStore.setState({ collections: [collection], items: [] }));
    expect(container.querySelector('style[data-dynamic-cosmetics]')?.textContent).toContain('twilight');
    act(() => useShopStore.getState().reset());
    expect(container.querySelector('style')).toBeNull();
  });
});
