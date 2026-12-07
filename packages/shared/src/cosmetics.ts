/** Public equipment contains catalog identifiers, never URLs, markup or styles. */
export const NEON_REVENANT = Object.freeze({
  avatar: 'spectral-crown', effect: 'neon-storm', frame: 'revenant-chassis',
  plate: 'ghostline', name: 'chromatic',
} as const);
export type CosmeticSlot = keyof typeof NEON_REVENANT;
export type Cosmetics = Partial<typeof NEON_REVENANT>;
export const COSMETIC_SLOTS = Object.keys(NEON_REVENANT) as CosmeticSlot[];

export function isCosmetics(value: unknown): value is Cosmetics {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, id]) => Object.hasOwn(NEON_REVENANT, key) && id === NEON_REVENANT[key as CosmeticSlot]);
}

/** Ignore unsupported peer items independently, retaining known slots. */
export function readCosmetics(raw: unknown): Cosmetics | null {
  if (typeof raw === 'string') {
    if (raw.length > 512) return null;
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const entries = COSMETIC_SLOTS.filter(key => record[key] === NEON_REVENANT[key]).map(key => [key, record[key]]);
  return entries.length ? Object.fromEntries(entries) as Cosmetics : null;
}

export function encodeCosmetics(value: Cosmetics | null): string | null {
  const equipment = readCosmetics(value);
  return equipment ? JSON.stringify(equipment) : null;
}
