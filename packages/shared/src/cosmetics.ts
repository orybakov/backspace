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
  { theme: 'frost', title: 'FROST TALE', items: {
    avatar: 'snow-diadem', effect: 'blizzard-veil', frame: 'ice-palace', plate: 'hoarfrost', name: 'frostbite',
  } },
  { theme: 'dragon', title: 'DRAGONFIRE', items: {
    avatar: 'dragon-horns', effect: 'ember-storm', frame: 'scale-armor', plate: 'molten-path', name: 'inferno',
  } },
  { theme: 'abyss', title: 'ABYSSAL TIDE', items: {
    avatar: 'coral-crown', effect: 'bioluminescence', frame: 'kraken-hull', plate: 'sunken-reef', name: 'tidal',
  } },
  { theme: 'pixel', title: 'PIXEL QUEST', items: {
    avatar: 'pixel-crown', effect: 'power-up', frame: 'cartridge', plate: 'level-one', name: 'arcade',
  } },
  { theme: 'clockwork', title: 'CLOCKWORK', items: {
    avatar: 'brass-goggles', effect: 'steam-vent', frame: 'gearwork', plate: 'copper-rail', name: 'brass-etched',
  } },
  { theme: 'aurora', title: 'AURORA BOREALIS', items: {
    avatar: 'polar-halo', effect: 'northern-veil', frame: 'glacier-rim', plate: 'tundra-night', name: 'aurora-shift',
  } },
  { theme: 'hollow', title: 'NIGHTMARE HOLLOW', items: {
    avatar: 'pumpkin-crown', effect: 'ghost-fog', frame: 'haunted-gate', plate: 'graveyard', name: 'witchfire',
  } },
  { theme: 'dynasty', title: 'GOLDEN DYNASTY', items: {
    avatar: 'pharaoh-nemes', effect: 'sandstorm', frame: 'temple-gold', plate: 'nile-dusk', name: 'hieroglyph',
  } },
  { theme: 'cosmocat', title: 'COSMO CAT', items: {
    avatar: 'astro-ears', effect: 'stardust-paws', frame: 'space-capsule', plate: 'milky-way', name: 'nebula-purr',
  } },
  { theme: 'grove', title: 'FOREST SPIRIT', items: {
    avatar: 'antler-wreath', effect: 'firefly-glow', frame: 'ancient-grove', plate: 'mossy-trail', name: 'verdant',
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
