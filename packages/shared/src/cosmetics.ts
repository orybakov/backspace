/** Public equipment contains catalog identifiers, never URLs, markup or styles. */
export const NEON_REVENANT = Object.freeze({
  avatar: 'spectral-crown', effect: 'neon-storm', frame: 'revenant-chassis',
  plate: 'ghostline', name: 'chromatic',
} as const);
export type CosmeticSlot = keyof typeof NEON_REVENANT;
export const COSMETIC_COLLECTIONS = [
  { theme: 'neon', title: 'NEON REVENANT', items: NEON_REVENANT },
  { theme: 'void', title: 'VOID SOVEREIGN', items: {
    avatar: 'astral-diadem', effect: 'void-portal', frame: 'observatory', plate: 'event-horizon', name: 'holographic',
  } },
  { theme: 'sakura', title: 'SAKURA.EXE', items: {
    avatar: 'circuit-blossom', effect: 'sakura-rain', frame: 'lacquer-garden', plate: 'petal-stream', name: 'blossom-gradient',
  } },
] as const;
type Collection = typeof COSMETIC_COLLECTIONS[number];
export type Cosmetics = { [K in CosmeticSlot]?: Collection['items'][K] };
export const COSMETIC_SLOTS = Object.keys(NEON_REVENANT) as CosmeticSlot[];

export function cosmeticTheme(slot: CosmeticSlot, id: unknown) {
  return COSMETIC_COLLECTIONS.find(collection => collection.items[slot] === id)?.theme;
}

export function isCosmetics(value: unknown): value is Cosmetics {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, id]) => Object.hasOwn(NEON_REVENANT, key) && cosmeticTheme(key as CosmeticSlot, id) !== undefined);
}

/** Ignore unsupported peer items independently, retaining known slots. */
export function readCosmetics(raw: unknown): Cosmetics | null {
  if (typeof raw === 'string') {
    if (raw.length > 512) return null;
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const entries = COSMETIC_SLOTS.filter(key => cosmeticTheme(key, record[key])).map(key => [key, record[key]]);
  return entries.length ? Object.fromEntries(entries) as Cosmetics : null;
}

export function encodeCosmetics(value: Cosmetics | null): string | null {
  const equipment = readCosmetics(value);
  return equipment ? JSON.stringify(equipment) : null;
}
