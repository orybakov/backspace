import { describe, expect, it } from 'vitest';
import { isCosmetics, mergeCosmetics, readCosmetics } from './cosmetics.js';
import { readSpaceTag } from './spaceTag.js';

const tag = { spaceId: '123', text: 'ИСКР', badge: 'bolt', color: 'rose' } as const;

describe('space tags', () => {
  it('normalizes letters and rejects punctuation or unlisted styles', () => {
    expect(readSpaceTag({ ...tag, text: 'искр' })?.text).toBe('ИСКР');
    expect(readSpaceTag({ ...tag, text: '@123' })).toBeNull();
    expect(readSpaceTag({ ...tag, color: '#ffffff' })).toBeNull();
  });
  it('accepts a wear request, but only displays complete peer snapshots', () => {
    expect(isCosmetics({ tag: { spaceId: '123' } })).toBe(true);
    expect(readCosmetics({ tag: { spaceId: '123' }, sound: 'bell' })).toEqual({ sound: 'bell' });
    expect(readCosmetics(JSON.stringify({ tag }))).toEqual({ tag });
  });
  it('retains the tag for older clients and removes it on explicit clear', () => {
    expect(mergeCosmetics({ tag }, { sound: 'bell' })).toEqual({ tag, sound: 'bell' });
    expect(mergeCosmetics({ tag, font: 'display', sound: 'bell' }, { tag: null })).toEqual({ font: 'display', sound: 'bell' });
  });
});
