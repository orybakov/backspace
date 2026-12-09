import type { CSSProperties } from 'react';
import { cosmeticTheme, decodeProfileStyle, isPremiumCosmetic, readCardStyle, DEFAULT_PROFILE_STYLE, type User } from '@backspace/shared';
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
  const layers = (['effect', 'frame', 'name', 'plate'] as const).flatMap(slot => {
    const theme = cosmeticTheme(slot, cosmetics?.[slot]);
    if (!theme) return [];
    return [`cosmetic-${slot}`, `${theme}-${slot}`, ...(isPremiumCosmetic(slot, cosmetics?.[slot]) ? [`premium-${slot}`] : [])];
  }).join(' ');
  // A collection name item already styles the name; the own effect only applies without one.
  const collectionName = Boolean(cosmeticTheme('name', cosmetics?.name));
  const nameClasses = [
    card.font ? `profile-font-${card.font}` : '',
    card.nameFx && !collectionName ? `profile-fx-${card.nameFx}` : '',
    card.font || card.nameFx || collectionName ? '' : `profile-name-${preset.name}`,
  ].filter(Boolean).join(' ');
  return {
    className: `profile-surface profile-bg-${preset.background} profile-decor-${preset.decoration} ${nameClasses} profile-status-${preset.status}${theme ? ' profile-card-themed' : ''} ${layers}`,
    style,
    banner: theme || preset.background !== 'default' ? `linear-gradient(120deg, ${from}, ${to})` : null,
    frame: preset.frame,
  };
}
