import { describe, expect, it, vi } from 'vitest';
import type { Embed } from '@backspace/shared';
import { visibleEmbeds } from './Message';

vi.mock('../../audio/AudioManager', () => ({ AudioManager: {} }));

const asset = `https://chat.test/api/emojis/assets/${'c'.repeat(64)}.webp`;
const embed = (id: string, url: string) => ({ id, url, embedType: 'image' }) as Embed;

describe('visibleEmbeds', () => {
  it('hides an embed of an inline custom emoji asset', () => {
    expect(visibleEmbeds(`<:hacker:${asset}>`, [embed('1', asset)])).toEqual([]);
  });

  it('keeps other embeds, and the asset URL when it is posted as a plain link', () => {
    const other = embed('2', 'https://example.com/a.png');
    expect(visibleEmbeds(`<:hacker:${asset}> https://example.com/a.png`, [embed('1', asset), other])).toEqual([other]);
    expect(visibleEmbeds(asset, [embed('1', asset)])).toHaveLength(1);
    expect(visibleEmbeds('text', undefined)).toEqual([]);
  });
});
