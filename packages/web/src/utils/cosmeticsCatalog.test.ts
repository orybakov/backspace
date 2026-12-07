import { describe, expect, it } from 'vitest';
import { COSMETIC_COLLECTIONS, COSMETIC_SLOTS, cosmeticTheme, readCosmetics } from '@backspace/shared';

describe('cosmetic catalog', () => {
  it('has thirteen complete collections with unique identifiers', () => {
    expect(COSMETIC_COLLECTIONS).toHaveLength(13);
    const ids = COSMETIC_COLLECTIONS.flatMap(set => COSMETIC_SLOTS.map(slot => set.items[slot]));
    expect(new Set(ids).size).toBe(13 * COSMETIC_SLOTS.length);
    expect(new Set(COSMETIC_COLLECTIONS.map(set => set.theme)).size).toBe(13);
  });

  it('mixes new collections slot by slot and rejects cross-slot ids', () => {
    expect(readCosmetics({ avatar: 'pixel-crown', frame: 'ice-palace', name: 'inferno', plate: 'dragon-horns' }))
      .toEqual({ avatar: 'pixel-crown', frame: 'ice-palace', name: 'inferno' });
    expect(cosmeticTheme('effect', 'firefly-glow')).toBe('grove');
  });
});
