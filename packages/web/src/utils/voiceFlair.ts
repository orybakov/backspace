import type { User } from '@backspace/shared';
import { resolveCosmeticTheme } from './shopCatalog';

/** The collection whose colour a person's voice presence takes: the first equipped slot that belongs to one. */
export function voiceTheme(user: Pick<User, 'cosmetics'> | null | undefined): string | undefined {
  const cosmetics = user?.cosmetics;
  if (!cosmetics) return undefined;
  for (const slot of ['avatar', 'frame', 'plate', 'effect', 'name'] as const) {
    const theme = resolveCosmeticTheme(slot, cosmetics[slot]);
    if (theme) return theme;
  }
  return undefined;
}
