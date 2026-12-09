import { describe, expect, it } from 'vitest';
import { emojiToCodepoints, splitUnicodeEmoji, twemojiUrl } from './twemoji';

describe('Twemoji filenames', () => {
  it.each([
    ['🇩🇪', '1f1e9-1f1ea'],
    ['👨‍👩‍👧‍👦', '1f468-200d-1f469-200d-1f467-200d-1f466'],
    ['👍🏽', '1f44d-1f3fd'],
    ['❤️', '2764'],
    ['1️⃣', '31-20e3'],
    ['©️', 'a9'],
    ['❤️‍🔥', '2764-fe0f-200d-1f525'],
    ['🇦\u200b', '1f1e6'],
  ])('%s → %s', (emoji, code) => {
    expect(emojiToCodepoints(emoji)).toBe(code);
    expect(twemojiUrl(emoji)).toBe(`/twemoji/${code}.webp`);
  });
});

describe('splitUnicodeEmoji', () => {
  it('splits out lone regional indicator letters as well as flags', () => {
    expect(splitUnicodeEmoji('a 🇦\u200b🇧 🇷🇺')).toEqual(['a ', '🇦', '\u200b', '🇧', ' ', '🇷🇺', '']);
    expect(twemojiUrl('🇦')).toBe('/twemoji/1f1e6.webp');
  });
});
