import type { CSSProperties } from 'react';
import { cosmeticTheme, decodeProfileStyle, isPremiumCosmetic, DEFAULT_PROFILE_STYLE, type User } from '@backspace/shared';
import { readableAccent } from '../platform/appearance';

export const PROFILE_PALETTES = {
  default: ['#292535', '#15141d'],
  aurora: ['#173f3b', '#332451'],
  sunset: ['#593339', '#30214b'],
  ocean: ['#193c52', '#212342'],
  midnight: ['#171924', '#29273e'],
} as const;

/** Validate again at rendering boundary: an older or malformed peer is harmless. */
export function profilePresentation(user: Pick<User, 'profileStyle' | 'accentColor' | 'cosmetics'>) {
  const preset = decodeProfileStyle(user.profileStyle) ?? DEFAULT_PROFILE_STYLE;
  const palette = PROFILE_PALETTES[preset.background];
  const color = user.accentColor && /^#[\da-f]{6}$/i.test(user.accentColor) ? user.accentColor : '#b4a6ff';
  const foreground = `rgb(${readableAccent(color).join(' ')})`;
  const style = {
    '--profile-accent': foreground,
    '--profile-from': palette[0],
    '--profile-to': palette[1],
    ...(preset.background !== 'default' ? { background: `linear-gradient(145deg, ${palette[0]}, ${palette[1]} 78%)` } : {}),
  } as CSSProperties;
  const cosmetics = user.cosmetics;
  const layers = (['effect', 'frame', 'name', 'plate'] as const).flatMap(slot => {
    const theme = cosmeticTheme(slot, cosmetics?.[slot]);
    if (!theme) return [];
    return [`cosmetic-${slot}`, `${theme}-${slot}`, ...(isPremiumCosmetic(slot, cosmetics?.[slot]) ? [`premium-${slot}`] : [])];
  }).join(' ');
  return {
    className: `profile-surface profile-bg-${preset.background} profile-decor-${preset.decoration} profile-name-${preset.name} profile-status-${preset.status} ${layers}`,
    style,
    banner: preset.background !== 'default' ? `linear-gradient(120deg, ${palette[0]}, ${palette[1]})` : null,
    frame: preset.frame,
  };
}
