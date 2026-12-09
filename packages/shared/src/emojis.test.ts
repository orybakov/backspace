import { describe, expect, it } from 'vitest';
import { customEmojiAssetIdsIn, customEmojiToken, customEmojiUrl, normalizeEmojiName, parseCustomEmojiTokens, plainTextForEmojis } from './emojis.js';

const assetId = 'a'.repeat(64);
const url = `https://chat.test/api/emojis/assets/${assetId}.webp`;
const raw = customEmojiToken('Wave_1', url);

describe('custom emoji protocol', () => {
  it('normalizes only valid names', () => {
    expect(normalizeEmojiName(' Wave_1 ')).toBe('Wave_1');
    for (const value of [null, 123, 'a', 'a'.repeat(33), 'a b', 'a-b', '你好']) {
      expect(normalizeEmojiName(value)).toBeUndefined();
    }
  });
  it('accepts canonical HTTP(S) assets only', () => {
    expect(customEmojiUrl(url)).toBe(url);
    expect(customEmojiUrl(url.replace('https:', 'http:'))).not.toBeNull();
    for (const value of ['javascript:alert(1)', 'data:image/png;base64,abc', url + '?x=1', url + '#',
      url.replace('chat.test', 'user:pass@chat.test'), url.replace('/assets/', '/x/../assets/'),
      url.replace('emojis', 'stickers'), url.replace(assetId, assetId.toUpperCase()), ' ' + url]) {
      expect(customEmojiUrl(value)).toBeNull();
    }
  });
  it('preserves surrounding text and recognizes adjacent tokens', () => {
    const emoji = { type: 'emoji', name: 'Wave_1', url, assetId, raw };
    expect(parseCustomEmojiTokens(`hi ${raw}${raw}!`)).toEqual([{ type: 'text', text: 'hi ' }, emoji, emoji, { type: 'text', text: '!' }]);
    expect(customEmojiAssetIdsIn(raw + raw)).toEqual([assetId]);
    expect(plainTextForEmojis(`hi ${raw}!`)).toBe('hi :Wave_1:!');
  });
  it('leaves malformed tokens and native emoji unchanged', () => {
    const text = `👍 <:a:${url}> <:bad-name:${url}> <:ok:${url}?x=1> ${url}`;
    expect(parseCustomEmojiTokens(text)).toEqual([{ type: 'text', text }]);
    expect(customEmojiAssetIdsIn(text)).toEqual([]);
    expect(plainTextForEmojis(text)).toBe(text);
    expect(plainTextForEmojis('')).toBe('');
  });
});
