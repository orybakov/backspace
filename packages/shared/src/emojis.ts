export const MAX_SPACE_EMOJIS = 200;
export const MAX_EMOJI_BYTES = 512 * 1024;
export const MAX_EMOJI_DIMENSION = 128;
export const EMOJI_UPLOADS_PER_MINUTE = 30;
export const EMOJI_NAME_PATTERN = /^[A-Za-z0-9_]{2,32}$/;
export const EMOJI_ASSET_ID_PATTERN = /^[a-f0-9]{64}$/;

export function normalizeEmojiName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.trim();
  return EMOJI_NAME_PATTERN.test(name) ? name : undefined;
}

export interface SpaceEmoji {
  id: string;
  spaceId: string;
  name: string;
  assetId: string;
  token: string;
  createdBy: string | null;
  createdAt: number;
}

/** Only canonical HTTP(S) asset endpoints are renderable. */
export function customEmojiUrl(candidate: string): string | null {
  try {
    const url = new URL(candidate);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    if (candidate.includes('?') || candidate.includes('#') || !/^\/api\/emojis\/assets\/[a-f0-9]{64}\.webp$/.test(url.pathname)) return null;
    return url.href === candidate ? candidate : null;
  } catch {
    return null;
  }
}

export function customEmojiToken(name: string, url: string): string {
  return `<:${name}:${url}>`;
}

export type CustomEmojiPart =
  | { type: 'text'; text: string }
  | { type: 'emoji'; name: string; url: string; assetId: string; raw: string };

export function parseCustomEmojiTokens(text: string): CustomEmojiPart[] {
  const parts: CustomEmojiPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/<:([A-Za-z0-9_]{2,32}):([^<>]+)>/g)) {
    const [raw, name, candidate] = match;
    const url = candidate === undefined ? null : customEmojiUrl(candidate);
    if (!url || name === undefined) continue;
    const assetId = url.slice(-69, -5);
    if (match.index > cursor) parts.push({ type: 'text', text: text.slice(cursor, match.index) });
    parts.push({ type: 'emoji', name, url, assetId, raw });
    cursor = match.index + raw.length;
  }
  if (cursor < text.length) parts.push({ type: 'text', text: text.slice(cursor) });
  return parts;
}

export function customEmojiAssetIdsIn(text: string): string[] {
  return [...new Set(parseCustomEmojiTokens(text).flatMap((part) => part.type === 'emoji' ? [part.assetId] : []))];
}

export function plainTextForEmojis(text: string): string {
  return parseCustomEmojiTokens(text).map((part) => part.type === 'emoji' ? `:${part.name}:` : part.text).join('');
}
