// Account-owned presentation. Only bounded preset identifiers cross the wire;
// all CSS, layout and assets remain application-owned.
export const PROFILE_BACKGROUNDS = ['default', 'aurora', 'sunset', 'ocean', 'midnight'] as const;
export const PROFILE_FRAMES = ['none', 'halo', 'orbit', 'double', 'dash'] as const;
export const PROFILE_NAMES = ['default', 'serif', 'mono', 'gradient'] as const;
export const PROFILE_STATUSES = ['default', 'pill', 'accent'] as const;
export const PROFILE_DECORATIONS = ['none', 'stars', 'grid', 'rings'] as const;
export interface ProfileStyle {
  version: 1;
  background: typeof PROFILE_BACKGROUNDS[number];
  frame: typeof PROFILE_FRAMES[number];
  name: typeof PROFILE_NAMES[number];
  status: typeof PROFILE_STATUSES[number];
  decoration: typeof PROFILE_DECORATIONS[number];
}
export const DEFAULT_PROFILE_STYLE: Readonly<ProfileStyle> = Object.freeze({
  version: 1, background: 'default', frame: 'none', name: 'default', status: 'default', decoration: 'none',
});
const STYLE_KEYS = ['version', 'background', 'frame', 'name', 'status', 'decoration'];
export function isProfileStyle(value: unknown): value is ProfileStyle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== STYLE_KEYS.length || !STYLE_KEYS.every((key) => Object.hasOwn(record, key))) return false;
  return record.version === 1 &&
    PROFILE_BACKGROUNDS.some((id) => record.background === id) &&
    PROFILE_FRAMES.some((id) => record.frame === id) &&
    PROFILE_NAMES.some((id) => record.name === id) &&
    PROFILE_STATUSES.some((id) => record.status === id) &&
    PROFILE_DECORATIONS.some((id) => record.decoration === id);
}
/** Stable key order, detaches caller objects and collapses the default to SQL NULL. */
export function encodeProfileStyle(value: ProfileStyle | null): string | null {
  if (!value || sameProfileStyle(value, DEFAULT_PROFILE_STYLE)) return null;
  return JSON.stringify({ version: 1, background: value.background, frame: value.frame, name: value.name, status: value.status, decoration: value.decoration });
}
export function decodeProfileStyle(value: unknown): ProfileStyle | null {
  let candidate = value;
  if (typeof value === 'string') {
    if (value.length > 512) return null;
    try { candidate = JSON.parse(value); } catch { return null; }
  }
  if (!isProfileStyle(candidate)) return null;
  const encoded = encodeProfileStyle(candidate);
  return encoded ? JSON.parse(encoded) as ProfileStyle : null;
}
export function sameProfileStyle(a: ProfileStyle | null | undefined, b: ProfileStyle | null | undefined): boolean {
  const left = a ?? DEFAULT_PROFILE_STYLE;
  const right = b ?? DEFAULT_PROFILE_STYLE;
  return STYLE_KEYS.every((key) => left[key as keyof ProfileStyle] === right[key as keyof ProfileStyle]);
}
