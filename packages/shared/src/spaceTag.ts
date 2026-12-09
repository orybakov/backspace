/** A space's short tag that members can wear next to their name. */
export const SPACE_TAG_BADGES = [
  'leaf', 'flame', 'star', 'moon', 'heart', 'bolt', 'crown', 'skull', 'snowflake', 'gem', 'sword', 'paw',
] as const;
export type SpaceTagBadge = typeof SPACE_TAG_BADGES[number];

export const SPACE_TAG_COLORS = ['rose', 'amber', 'lime', 'teal', 'sky', 'violet', 'pink', 'slate'] as const;
export type SpaceTagColor = typeof SPACE_TAG_COLORS[number];

export interface SpaceTag {
  text: string;
  badge: SpaceTagBadge;
  color: SpaceTagColor;
}

/** The snapshot a member wears, kept in their cosmetics so it federates with them. */
export interface WornSpaceTag extends SpaceTag {
  spaceId: string;
}

const TAG_TEXT = /^[\p{L}\p{N}]{2,4}$/u;

/** Uppercases and validates tag text: 2 to 4 letters or digits. */
export function normalizeSpaceTagText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().toUpperCase();
  return TAG_TEXT.test(text) ? text : null;
}

export function readSpaceTag(raw: unknown): SpaceTag | null {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const text = normalizeSpaceTagText(record.text);
  if (!text) return null;
  if (!(SPACE_TAG_BADGES as readonly unknown[]).includes(record.badge)) return null;
  if (!(SPACE_TAG_COLORS as readonly unknown[]).includes(record.color)) return null;
  return { text, badge: record.badge as SpaceTagBadge, color: record.color as SpaceTagColor };
}

export function readWornSpaceTag(raw: unknown): WornSpaceTag | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const spaceId = (raw as Record<string, unknown>).spaceId;
  if (typeof spaceId !== 'string' || !spaceId || spaceId.length > 64) return null;
  const tag = readSpaceTag(raw);
  return tag ? { spaceId, ...tag } : null;
}
