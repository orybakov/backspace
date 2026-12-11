// Shared by the server's URL publisher and all client asset consumers.
// Reject ambiguous spellings and characters unsafe in quoted CSS URLs before parsing.
const originPattern = /^https?:\/\/[^/?#@\s"'()<>\\\x00-\x1f\x7f]+\/?$/i;
const assetPathPattern = /^\/api\/shop\/assets\/[0-9a-f]{64}\.(?:webp|png|ogg)$/;

export function cosmeticAssetPublicOrigin(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || originPattern.exec(raw)?.[0] !== raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || originPattern.exec(url.origin)?.[0] !== url.origin) return undefined;
    const loopback = url.hostname === 'localhost' || url.hostname === '[::1]' || url.hostname === '127.0.0.1';
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback) ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export function isCosmeticAssetUrl(raw: unknown, kind: 'image' | 'audio'): raw is string {
  if (typeof raw !== 'string') return false;
  const marker = '/api/shop/assets/';
  const index = raw.indexOf(marker);
  if (index < 0) return false;
  const prefix = raw.slice(0, index);
  const path = raw.slice(index);
  if (assetPathPattern.exec(path)?.[0] !== path || (kind === 'audio') !== path.endsWith('.ogg')) return false;
  return prefix === '' || (!prefix.endsWith('/') && cosmeticAssetPublicOrigin(prefix) !== undefined);
}
