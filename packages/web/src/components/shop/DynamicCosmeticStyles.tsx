import { useMemo } from 'react';
import { COSMETIC_COLLECTIONS, isSafeCosmeticId, type CatalogCollectionEntry, type CatalogItemEntry } from '@backspace/shared';
import { useShopStore } from '../../stores/shopStore';
import { cosmeticRenderIdentity, isCatalogImageUrl } from '../../utils/shopCatalog';

const hex = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
const image = (value: unknown) => isCatalogImageUrl(value) ? `url("${value}")` : undefined;
const percent = (value: unknown) => {
  if (typeof value !== 'string' || !/^-?\d+(?:\.\d+)?%$/.test(value)) return undefined;
  const n = Number(value.slice(0, -1));
  return Number.isFinite(n) && n >= -100 && n <= 100 ? `${n}%` : undefined;
};
const bounded = (value: unknown, min: number, max: number, unit = '') =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.min(max, Math.max(min, value))}${unit}` : undefined;
function rgb(value: unknown) {
  return typeof value === 'string' && /^\d{1,3} \d{1,3} \d{1,3}$/.test(value) && value.split(' ').every(n => Number(n) <= 255) ? value : undefined;
}
// Item identities contain ':' to avoid collisions with collection themes.
const itemClass = (identity: string, slot: string) => `[class~="${identity}-${slot}"]`;

type Declarations = Record<string, string | undefined>;
export function buildDynamicCosmeticCss(collections: readonly CatalogCollectionEntry[], items: readonly CatalogItemEntry[]): string {
  const rules: string[] = [];
  const rule = (selector: string, declarations: Declarations) => {
    const body = Object.entries(declarations).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}: ${value};`).join(' ');
    if (body) rules.push(`${selector} { ${body} }`);
  };
  const builtinThemes = new Set<string>(COSMETIC_COLLECTIONS.map(c => c.theme));
  const dynamicCollections = new Map(collections.filter(c => !c.renderSpec?.builtinCss && isSafeCosmeticId(c.theme) && !builtinThemes.has(c.theme) && c.scope !== 'space').map(c => [c.theme, c]));
  for (const [theme, c] of dynamicCollections) {
    const accent = hex(c.palette?.accent);
    const from = hex(c.palette?.gradientFrom);
    const to = hex(c.palette?.gradientTo);
    const gradient = from && to ? `linear-gradient(135deg, ${from}, ${to})` : undefined;
    const asset = image(c.heroAssetUrl) ?? image(c.renderSpec?.assetUrl);
    const glow = hex(c.renderSpec?.glowHex) ?? accent;
    const scene = asset ? `${asset}${gradient ? `, ${gradient}` : ''}` : gradient;
    rule(`[data-collection="${theme}"]`, {
      '--cosmetic-scene': scene, '--cosmetic-backdrop': scene,
      '--cosmetic-glow': glow, '--cosmetic-accent': accent, '--cosmetic-theme-glow': glow,
    });
    rule(`[data-voice-theme="${theme}"]`, { '--voice-rgb': rgb(c.palette?.voiceRgb) });
  }
  for (const item of items) {
    const identity = cosmeticRenderIdentity(item);
    if (!identity?.startsWith('item:') || item.slot === 'sound') continue;
    const theme = item.collectionTheme;
    const c = isSafeCosmeticId(theme) ? collections.find(c => c.theme === theme && c.scope !== 'space') : undefined;
    const spec = item.renderSpec ?? {};
    const asset = image(spec.assetUrl);
    const from = hex(item.palette?.gradientFrom) ?? hex(c?.palette?.gradientFrom);
    const to = hex(item.palette?.gradientTo) ?? hex(c?.palette?.gradientTo);
    const gradient = from && to ? `linear-gradient(135deg, ${from}, ${to})` : undefined;
    const accent = hex(spec.accentHex) ?? hex(item.palette?.accent) ?? hex(c?.palette?.accent);
    const glow = hex(spec.glowHex) ?? accent;
    const isDefault = isSafeCosmeticId(theme) && dynamicCollections.get(theme)?.items[item.slot] === item.id;
    const collection = isDefault ? `[data-collection="${theme}"]` : undefined;
    const poster = collection ? `${collection} .poster-${item.slot}` : undefined;
    const slot = itemClass(identity, item.slot);
    const selectors = (...values: (string | undefined)[]) => values.filter(Boolean).join(', ');
    switch (item.slot) {
      case 'avatar': {
        const ornament = `[data-ornament="${identity}"]`;
        const fit = bounded(spec.ornamentFit, .5, 1.2);
        rule(selectors(ornament, poster), {
          '--cosmetic-avatar': asset ?? 'none', '--cosmetic-small': image(spec.smallAssetUrl) ?? asset ?? 'none',
          '--cosmetic-glow': glow, '--ornament-inset': percent(spec.ornamentInset),
          '--ornament-inset-small': percent(spec.ornamentInsetSmall), '--ornament-fit': fit,
        });
        if (fit) rule(`${ornament}[data-ornament-fit=compact] > .avatar-core`, { transform: 'scale(var(--ornament-fit))' });
        break;
      }
      case 'plate': {
        const scene = asset ? `${asset}${gradient ? `, ${gradient}` : ''}` : gradient ?? 'none';
        rule(selectors(`[data-plate="${item.id}"]`, slot, poster), { '--cosmetic-scene': scene, '--cosmetic-backdrop': scene });
        rule(`[data-plate="${item.id}"]`, { 'background-size': 'auto, cover, cover', 'background-repeat': 'no-repeat', 'background-position': 'center' });
        if (gradient) rule(`.profile-surface${slot}.premium-plate`, {
          background: `linear-gradient(180deg, transparent 0 14%, rgb(7 6 12 / .5) 34%, rgb(7 6 12 / .74) 62%, rgb(7 6 12 / .55) 100%), linear-gradient(90deg, rgb(7 6 12 / .55), transparent 75%), ${asset ? `${asset} center top / cover no-repeat, ` : ''}${gradient} !important`,
        });
        break;
      }
      case 'frame': {
        rule(selectors(slot, poster), { '--cosmetic-frame': asset ?? 'none' });
        const slice = bounded(spec.borderSlice, 8, 512);
        const width = bounded(spec.borderWidthPx, 4, 80, 'px');
        if (asset && (slice || width)) {
          rule(`.profile-surface${slot}.cosmetic-frame::after, .profile-surface${slot}.premium-frame::after`, {
            'border-width': width,
            'border-image': `var(--cosmetic-frame) ${slice ?? '128'} / ${width ?? '42px'} stretch`,
          });
        }
        break;
      }
      case 'effect': {
        const particles = spec.effectMode === 'particles';
        rule(selectors(slot, poster), {
          [particles ? '--cosmetic-particles' : '--cosmetic-overlay']: asset ?? 'none',
          '--cosmetic-drift': spec.driftDirection === 'normal' || spec.driftDirection === 'reverse' ? spec.driftDirection : undefined,
          '--cosmetic-drift-time': bounded(spec.driftSeconds, 5, 180, 's'), '--cosmetic-glow': glow,
        });
        if (particles) {
          if (poster) rule(poster, { 'background-image': 'var(--cosmetic-particles), var(--cosmetic-scene, none)', 'background-size': '150px, cover', 'background-repeat': 'repeat, no-repeat' });
        } else rule(`.profile-surface${slot}.cosmetic-effect .neon-banner::before`, { '--cosmetic-scene': gradient ?? 'none' });
        break;
      }
      case 'name': {
        const stops = Array.isArray(spec.nameGradientStops) && spec.nameGradientStops.length <= 16 ? Array.from(spec.nameGradientStops, hex) : [];
        const name = stops.length >= 2 && stops.every(Boolean) ? `linear-gradient(100deg, ${stops.join(', ')})` : undefined;
        const tokens = { '--cosmetic-accent': accent, '--cosmetic-name': name, '--cosmetic-theme-glow': glow };
        rule(slot, tokens);
        const names = selectors(`.profile-surface${slot} .profile-name`, `[data-cosmetic-name="${item.id}"]`, poster);
        rule(names, {
          ...tokens, color: hex(spec.nameColorHex) ?? accent,
          'text-shadow': glow ? `0 0 10px ${glow}88` : undefined,
          'font-family': spec.nameMonoFont === true ? 'ui-monospace, monospace' : undefined,
        });
        if (name) {
          rule(names, { 'background-image': 'var(--cosmetic-name)', 'background-size': '220% 100%', 'background-clip': 'text', '-webkit-background-clip': 'text', '-webkit-text-fill-color': 'transparent' });
          if (spec.nameAnimated === true) rules.push(`@media (prefers-reduced-motion: no-preference) { html:not([data-animations=off]) :is(${names}) { animation: cosmetic-name-flow 6s ease-in-out infinite alternate; } }`);
        }
        break;
      }
    }
  }
  return rules.join('\n');
}

export function DynamicCosmeticStyles() {
  const collections = useShopStore(s => s.collections);
  const items = useShopStore(s => s.items);
  const archivedCollections = useShopStore(s => s.archivedCollections);
  const archivedItems = useShopStore(s => s.archivedItems);
  const cssText = useMemo(() => buildDynamicCosmeticCss(
    [...collections, ...archivedCollections.filter(c => !collections.some(active => active.theme === c.theme))],
    [...items, ...archivedItems],
  ), [collections, items, archivedCollections, archivedItems]);
  return cssText ? <style data-dynamic-cosmetics>{cssText}</style> : null;
}
