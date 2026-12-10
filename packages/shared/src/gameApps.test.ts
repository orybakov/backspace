import { describe, expect, it } from 'vitest';
import { isCosmetics, mergeCosmetics, readCosmetics } from './cosmetics.js';

const game = { id: 1234567, title: 'Outside the catalog' };
const games = [game.title, 'Custom'];
const gameApps = [game];
describe('Steam game metadata', () => {
  it('reads old titles and round-trips selected app IDs', () => {
    expect(readCosmetics({ games })).toEqual({ games });
    expect(readCosmetics(JSON.stringify({ games, gameApps }))).toEqual({ games, gameApps });
    expect(isCosmetics({ games, gameApps })).toBe(true);
  });
  it('preserves IDs through legacy and partial updates and removes them with titles', () => {
    const previous = { games, gameApps, sound: 'bell' };
    expect(mergeCosmetics(previous, { games })).toEqual(previous);
    expect(mergeCosmetics(previous, { font: 'display', sound: 'bell' })).toEqual({ ...previous, font: 'display' });
    expect(mergeCosmetics(previous, null)).toEqual({ games, gameApps });
    expect(mergeCosmetics(previous, { games: ['Custom'] })).toEqual({ games: ['Custom'], sound: 'bell' });
    expect(mergeCosmetics(previous, { games: [] })).toEqual({ sound: 'bell' });
  });
  it('rejects invalid IDs and ignores unsupported metadata while retaining titles', () => {
    expect(isCosmetics({ gameApps: [{ ...game, id: -1 }] })).toBe(false);
    expect(isCosmetics({ gameApps: [game, { ...game, title: 'Other' }] })).toBe(false);
    expect(readCosmetics({ games, gameApps: [{ ...game, id: 'invalid' }] })).toEqual({ games });
    expect(readCosmetics({ games: ['Custom'], gameApps })).toEqual({ games: ['Custom'] });
  });
});
