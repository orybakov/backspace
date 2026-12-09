import type { EmojiMartData } from '@emoji-mart/data';
import type { SpaceEmoji } from '@backspace/shared/src/emojis';

export type EmojiCandidate = { id: string; name: string; insertion: string; token?: string; spaceName?: string };
export type NamedEmoji = SpaceEmoji & { spaceName: string };

export function emojiTrigger(value: string, cursor: number) {
  const prefix = value.slice(0, cursor);
  let code = 0;
  for (const tick of prefix.matchAll(/`+/g)) {
    if (!code) code = tick[0].length;
    else if (code === tick[0].length || code >= 3 && tick[0].length >= code) code = 0;
  }
  if (code) return null;
  const match = /(?:^|[ \n]):([A-Za-z0-9_]{2,}:?)$/.exec(value.slice(0, cursor));
  if (!match) return null;
  const closed = match[1]!.endsWith(':');
  const query = closed ? match[1]!.slice(0, -1) : match[1]!;
  return { query, closed, startIndex: cursor - query.length - 1 - Number(closed) };
}

export function exactEmoji(emojis: NamedEmoji[], query: string, spaceId?: string) {
  const matches = emojis.filter(e => e.name.toLowerCase() === query.toLowerCase());
  const local = matches.filter(e => e.spaceId === spaceId);
  return local.length === 1 ? local[0] : matches.length === 1 ? matches[0] : undefined;
}

export function emojiMatches(emojis: NamedEmoji[], query: string, data: EmojiMartData | null, spaceId?: string): EmojiCandidate[] {
  const q = query.toLowerCase();
  const custom = emojis.filter(e => e.name.toLowerCase().includes(q)).sort((a, b) => Number(b.spaceId === spaceId) - Number(a.spaceId === spaceId));
  const result: EmojiCandidate[] = custom.slice(0, 10).map(e => ({ id: `${e.spaceId}/${e.id}`, name: e.name, token: e.token, insertion: e.token + ' ', spaceName: e.spaceName }));
  if (data && result.length < 10) {
    const codes = [...Object.keys(data.emojis), ...Object.keys(data.aliases)].filter(code => code.includes(q)).sort((a, b) => Number(b.startsWith(q)) - Number(a.startsWith(q)));
    const seen = new Set<string>();
    for (const code of codes) {
      const emoji = data.emojis[data.aliases[code] ?? code];
      if (!emoji || seen.has(emoji.id) || !emoji.skins[0]?.native) continue;
      seen.add(emoji.id);
      result.push({ id: emoji.id, name: code, insertion: emoji.skins[0].native });
      if (result.length === 10) break;
    }
  }
  return result;
}
