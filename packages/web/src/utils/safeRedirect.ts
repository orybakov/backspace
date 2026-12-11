export const DEFAULT_AUTH_REDIRECT = '/channels/@me';

const DUMMY_ORIGIN = 'https://backspace.local';
const ALLOWED_ROUTE_PREFIXES = ['/channels', '/join', '/shop', '/explore', '/backspace', '/download'] as const;

function hasControlOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127 || code === 92) return true;
  }
  return false;
}

/**
 * Validates an in-app post-auth redirect path and drops unsafe or off-origin targets.
 */
export function safeRedirectPath(
  raw: string | null | undefined,
  fallback = DEFAULT_AUTH_REDIRECT,
): string {
  if (!raw || hasControlOrBackslash(raw)) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//')) return fallback;
  try {
    const parsed = new URL(raw, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) return fallback;
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) return fallback;
    const isAllowed = ALLOWED_ROUTE_PREFIXES.some(
      (prefix) => parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`),
    );
    if (!isAllowed) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
