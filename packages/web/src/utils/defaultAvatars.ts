const files = import.meta.glob<string>('../assets/avatars/anime/*.webp', { eager: true, query: '?url', import: 'default' });

/** Built-in avatars, shown to people without an uploaded picture and offered in account settings. */
export const DEFAULT_AVATARS: readonly { id: string; url: string }[] = Object.keys(files)
  .sort()
  .map(path => ({ id: path.slice(path.lastIndexOf('/') + 1, -'.webp'.length), url: files[path]! }));

function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  return hash;
}

/** The same user always gets the same picture, wherever they are shown. */
export function defaultAvatarFor(userId?: string | null): string | null {
  if (!userId || DEFAULT_AVATARS.length === 0) return null;
  return DEFAULT_AVATARS[hashString(userId) % DEFAULT_AVATARS.length]!.url;
}

const bannerFiles = import.meta.glob<string>('../assets/banners/anime/*.webp', { eager: true, query: '?url', import: 'default' });
const DEFAULT_BANNERS = Object.keys(bannerFiles).sort().map(path => bannerFiles[path]!);

/** A built-in scenery banner for profiles that have no upload, accent colour or profile background. */
export function defaultBannerFor(userId?: string | null): string | null {
  if (!userId || DEFAULT_BANNERS.length === 0) return null;
  // Offset so the banner does not move in lockstep with the default avatar.
  return `center / cover no-repeat url("${DEFAULT_BANNERS[hashString(`banner:${userId}`) % DEFAULT_BANNERS.length]}")`;
}
