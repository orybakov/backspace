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
