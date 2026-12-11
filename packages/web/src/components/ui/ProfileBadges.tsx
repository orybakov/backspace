import { useTranslation } from 'react-i18next';
import { COSMETIC_SLOTS, type User } from '@backspace/shared';
import { useShopStore } from '../../stores/shopStore';
import { resolveIsCollector } from '../../utils/shopCatalog';

type BadgeId = 'admin' | 'founder' | 'since' | 'frost' | 'collector';

/** Midnight Frost 2026 runs until 20 January 2027; accounts made before it ends took part. */
const FROST_2026_END = Date.UTC(2027, 0, 21);
/** Legacy founder cutoff for profiles without an assigned founder number. */
const FOUNDERS_END = Date.UTC(2027, 0, 1);

/** Badges are derived from the profile itself. */
export function profileBadges(user: Pick<User, 'isAdmin' | 'createdAt' | 'homeInstance'> & { cosmetics?: User['cosmetics']; founderNumber?: User['founderNumber'] }): { id: BadgeId; year?: number; number?: number }[] {
  const badges: { id: BadgeId; year?: number; number?: number }[] = [];
  if (user.isAdmin && !user.homeInstance) badges.push({ id: 'admin' });
  if (!user.homeInstance) {
    if (typeof user.founderNumber === 'number') {
      if (Number.isInteger(user.founderNumber) && user.founderNumber >= 1 && user.founderNumber <= 100) {
        badges.push({ id: 'founder', number: user.founderNumber });
      }
    } else if (user.founderNumber === undefined && user.createdAt > 0 && user.createdAt < FOUNDERS_END) {
      badges.push({ id: 'founder' });
    }
  }
  if (user.createdAt > 0) badges.push({ id: 'since', year: new Date(user.createdAt).getUTCFullYear() });
  if (user.createdAt > 0 && user.createdAt < FROST_2026_END) badges.push({ id: 'frost' });
  const cosmetics = user.cosmetics as Record<string, unknown> | null | undefined;
  if (cosmetics && COSMETIC_SLOTS.some(slot => resolveIsCollector(slot, cosmetics[slot]))) badges.push({ id: 'collector' });
  return badges;
}

const ICONS: Record<BadgeId, string> = {
  admin: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z',
  founder: 'M4 20h16M6 20V10l6-6 6 6v10M10 20v-5h4v5',
  since: 'M7 3v3M17 3v3M4 9h16M5 6h14v14H5z',
  frost: 'M12 2v20M4.9 7l14.2 10M19.1 7L4.9 17M9 4l3 3 3-3M9 20l3-3 3 3',
  collector: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7L12 3z',
};

/** Icon-only row for compact cards: past this many, the rest fold into a "+N" chip. */
const COMPACT_LIMIT = 4;

export function ProfileBadges({ user, className = '', compact = false }: { user: Parameters<typeof profileBadges>[0]; className?: string; compact?: boolean }) {
  const { t } = useTranslation('social');
  useShopStore(s => s.items); // A refreshed catalog can change the collector badge.
  const badges = profileBadges(user);
  if (badges.length === 0) return null;
  const label = (badge: typeof badges[number]) => badge.id === 'founder' && badge.number !== undefined
    ? t('profile.badges.founderNumber', { number: badge.number })
    : t(`profile.badges.${badge.id}`, { year: badge.year });
  const icon = (id: BadgeId, size: string) => (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[id]} />
    </svg>
  );
  if (compact) {
    const shown = badges.length > COMPACT_LIMIT ? badges.slice(0, COMPACT_LIMIT - 1) : badges;
    const rest = badges.slice(shown.length);
    return (
      <ul className={`profile-badges profile-badges-compact flex flex-nowrap items-center gap-1 ${className}`} aria-label={t('profile.badges.label')}>
        {shown.map(badge => (
          <li key={badge.id} data-badge={badge.id} title={label(badge)} aria-label={label(badge)}
            className="profile-badge-icon inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-black/25 text-txt-secondary">
            {icon(badge.id, 'h-3.5 w-3.5')}
          </li>
        ))}
        {rest.length > 0 && (
          <li title={rest.map(label).join(', ')} aria-label={`${t('profile.badges.more', { n: rest.length })}: ${rest.map(label).join(', ')}`} data-badge="more"
            className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-white/10 bg-black/25 px-1 text-[11px] font-semibold text-txt-secondary">
            +{rest.length}
          </li>
        )}
      </ul>
    );
  }
  return (
    <ul className={`profile-badges flex flex-wrap gap-1.5 ${className}`} aria-label={t('profile.badges.label')}>
      {badges.map(badge => (
        <li key={badge.id} data-badge={badge.id}
          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-txt-secondary">
          {icon(badge.id, 'h-3 w-3')}
          {label(badge)}
        </li>
      ))}
    </ul>
  );
}
