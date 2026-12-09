import { describe, expect, it } from 'vitest';
import { emojiTrigger, exactEmoji, emojiMatches, type NamedEmoji } from './composerEmojis';
const emoji: NamedEmoji = { id: '1', spaceId: 'a', spaceName: 'A', name: 'party', assetId: 'a'.repeat(64), token: `<:party:https://example.com/api/emojis/assets/${'a'.repeat(64)}.webp>`, createdBy: null, createdAt: 1 };
const other = { ...emoji, id: '2', spaceId: 'b' };
describe('colon autocomplete', () => {
  it('recognizes boundaries and closing colon', () => {
    expect(emojiTrigger('x :pa', 5)).toEqual({ query: 'pa', closed: false, startIndex: 2 });
    expect(emojiTrigger(':party:', 7)?.closed).toBe(true);
    expect(emojiTrigger('x:pa', 4)).toBeNull();
    expect(emojiTrigger(':p', 2)).toBeNull();
  });
  it('prioritizes local matches and inserts the full token', () => {
    expect(emojiMatches([other, emoji], 'pa', null, 'a')[0]?.insertion).toBe(emoji.token + ' ');
    expect(exactEmoji([other, emoji], 'party')).toBeUndefined();
    expect(exactEmoji([other, emoji], 'party', 'a')).toBe(emoji);
  });
});

it('does not trigger inside code', () => {
  for (const value of ['`x :party:`', '``x :party:``']) expect(emojiTrigger(value, value.indexOf(':party:') + 7)).toBeNull();
  for (const value of ['```\n:party:', '~~~\n:party:']) expect(emojiTrigger(value, value.length)).toBeNull();
  for (const value of ['`x` :party:', '`x :party:', '\\`x :party:', '~~~\nx\n~~~\n:party:']) expect(emojiTrigger(value, value.length)?.closed).toBe(true);
});
