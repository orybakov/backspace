import type { CSSProperties } from 'react';
import { decodeProfileStyle, readCardStyle, DEFAULT_PROFILE_STYLE, type User } from '@backspace/shared';
import { COSMETIC_COLLECTIONS, cosmeticRenderIdentity, resolveCatalogItem, resolveCosmeticRenderIdentity, resolveCosmeticTheme, resolveIsCollector } from './shopCatalog';
import { accessibleAccent, readableAccent } from '../platform/appearance';

export const PROFILE_PALETTES = {
  default: ['#292535', '#15141d'],
  aurora: ['#173f3b', '#332451'],
  sunset: ['#593339', '#30214b'],
  ocean: ['#193c52', '#212342'],
  midnight: ['#171924', '#29273e'],
} as const;

const rgb = (channels: number[]) => `rgb(${channels.join(' ')})`;

/** Validate again at rendering boundary: an older or malformed peer is harmless. */
export function profilePresentation(user: Pick<User, 'profileStyle' | 'accentColor' | 'cosmetics'>) {
  const preset = decodeProfileStyle(user.profileStyle) ?? DEFAULT_PROFILE_STYLE;
  const palette = PROFILE_PALETTES[preset.background];
  const color = user.accentColor && /^#[\da-f]{6}$/i.test(user.accentColor) ? user.accentColor : '#b4a6ff';
  const foreground = rgb(readableAccent(color));
  const card = readCardStyle(user.cosmetics);
  // Own card colours win over the preset palette. Darkened until white text stays readable.
  const theme = card.cardFrom && card.cardTo ? [rgb(accessibleAccent(card.cardFrom)), rgb(accessibleAccent(card.cardTo))] : null;
  const from = theme?.[0] ?? palette[0];
  const to = theme?.[1] ?? palette[1];
  const style = {
    '--profile-accent': foreground,
    '--profile-from': from,
    '--profile-to': to,
    ...(theme ? { background: `linear-gradient(180deg, ${from}, ${to})` }
      : preset.background !== 'default' ? { background: `linear-gradient(145deg, ${from}, ${to} 78%)` } : {}),
  } as CSSProperties;
  const cosmetics = user.cosmetics;
  // The own name effect is the later, explicit choice: it replaces a collection name item.
  const layers = (['effect', 'frame', 'name', 'plate'] as const).filter(slot => slot !== 'name' || !card.nameFx).flatMap(slot => {
    const item = resolveCatalogItem(slot, cosmetics?.[slot]);
    const identity = cosmeticRenderIdentity(item);
    if (!identity) return [];
    const theme = resolveCosmeticTheme(slot, cosmetics?.[slot]);
    // Keep legacy non-bundled theme markers, but never apply a built-in theme
    // class to a custom item. Only the item identity selects custom artwork.
    const legacyTheme = identity !== theme && theme && theme !== 'premium' && theme !== 'cosmetic'
      && !COSMETIC_COLLECTIONS.some(c => c.theme === theme) ? theme : undefined;
    const collector = resolveIsCollector(slot, cosmetics?.[slot]);
    // Built-in collector artwork already includes all of the premium layers.
    // Pack items choose the effect and backdrop render modes independently of rarity.
    const premium = slot === 'effect'
      ? (item?.renderSpec?.effectMode ? item.renderSpec.effectMode === 'particles' : item?.renderSpec?.builtinCss && collector)
      : slot === 'plate'
        ? (item?.renderSpec?.backdropMode ? item.renderSpec.backdropMode === 'full_card' : item?.renderSpec?.builtinCss && collector)
        : collector;
    return [`cosmetic-${slot}`, `${legacyTheme ?? identity}-${slot}`, ...(premium ? [`premium-${slot}`] : []), ...(legacyTheme ? [`${identity}-${slot}`] : [])];
  }).join(' ');
  const collectionName = !card.nameFx && Boolean(resolveCosmeticRenderIdentity('name', cosmetics?.name));
  const legacyNameClass = card.font || card.nameFx || collectionName ? '' : `profile-name-${preset.name}`;
  const nameClasses = [
    card.font ? `profile-font-${card.font}` : '',
    card.nameFx ? `profile-fx-${card.nameFx}` : '',
    legacyNameClass,
  ].filter(Boolean).join(' ');
  return {
    className: `profile-surface profile-bg-${preset.background} profile-decor-${preset.decoration} ${nameClasses} profile-status-${preset.status}${theme ? ' profile-card-themed' : ''} ${layers}`,
    style,
    legacyNameClass,
    banner: theme || preset.background !== 'default' ? `linear-gradient(120deg, ${from}, ${to})` : null,
    frame: preset.frame,
  };
}

/**
 * Name styling for rows outside the card (member lists, DMs), matching the
 * card. The own effect is the person's explicit choice and wins over a role
 * colour; without one, the role colour wins over a collection name item.
 */
export function nameStyleProps(user: Pick<User, 'accentColor' | 'cosmetics'>, roleStyle?: CSSProperties) {
  const card = readCardStyle(user.cosmetics);
  const fx = card.nameFx;
  const color = user.accentColor && /^#[\da-f]{6}$/i.test(user.accentColor) ? user.accentColor : '#b4a6ff';
  return {
    'data-cosmetic-name': roleStyle || fx || !resolveCatalogItem('name', user.cosmetics?.name) ? undefined : user.cosmetics?.name,
    'data-name-font': card.font,
    'data-name-fx': fx,
    style: fx ? { '--profile-accent': rgb(readableAccent(color)) } as CSSProperties : roleStyle,
  };
}
