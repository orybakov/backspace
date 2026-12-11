import { describe, expect, it } from 'vitest';
import { COSMETIC_COLLECTIONS, COSMETIC_SLOTS, cosmeticTheme, isPremiumCosmetic, readCosmetics } from '@backspace/shared';

describe('cosmetic catalog', () => {
  it('has nineteen complete collections with unique identifiers', () => {
    expect(COSMETIC_COLLECTIONS).toHaveLength(19);
    const ids = COSMETIC_COLLECTIONS.flatMap(set => COSMETIC_SLOTS.map(slot => set.items[slot]));
    expect(new Set(ids).size).toBe(19 * COSMETIC_SLOTS.length);
    expect(new Set(COSMETIC_COLLECTIONS.map(set => set.theme)).size).toBe(19);
  });

  it('retains safe ids for federation but resolves only matching catalog slots', () => {
    expect(readCosmetics({ avatar: 'pixel-crown', frame: 'ice-palace', name: 'inferno', plate: 'dragon-horns' }))
      .toEqual({ avatar: 'pixel-crown', frame: 'ice-palace', name: 'inferno', plate: 'dragon-horns' });
    expect(cosmeticTheme('plate', 'dragon-horns')).toBeUndefined();
    expect(cosmeticTheme('effect', 'firefly-glow')).toBe('grove');
    expect(cosmeticTheme('plate', 'crimson-shrine')).toBe('bloodmoon');
    expect(isPremiumCosmetic('frame', 'observatory')).toBe(true);
    expect(isPremiumCosmetic('frame', 'revenant-chassis')).toBe(false);
    expect(cosmeticTheme('avatar', 'frost-star-ring')).toBe('midnight');
    expect(isPremiumCosmetic('plate', 'frost-panorama')).toBe(true);
  });
});
