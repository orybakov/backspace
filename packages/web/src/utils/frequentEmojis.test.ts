import { afterEach, expect, it, vi } from 'vitest';
import { getFrequentEmojis, recordEmojiUse } from './frequentEmojis';
afterEach(() => { localStorage.clear(); vi.useRealTimers(); });
it('ranks by frequency and decayed recency', () => {
  vi.useFakeTimers(); vi.setSystemTime(0);
  recordEmojiUse('a'); recordEmojiUse('a');
  vi.setSystemTime(28 * 86400000); recordEmojiUse('b');
  expect(getFrequentEmojis()).toEqual(['b', 'a']);
  expect(getFrequentEmojis(1)).toEqual(['b']);
});
it('recovers from malformed storage and caps entries', () => {
  localStorage.setItem('backspace.frequentEmojis.v1', '{');
  expect(getFrequentEmojis()).toEqual([]);
  for (let i = 0; i < 110; i++) recordEmojiUse(String(i));
  expect(getFrequentEmojis(200)).toHaveLength(100);
});
