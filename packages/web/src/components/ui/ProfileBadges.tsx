import { useTranslation } from 'react-i18next';
import { COSMETIC_SLOTS, isPremiumCosmetic, type User } from '@backspace/shared';

type BadgeId = 'admin' | 'founder' | 'since' | 'frost' | 'collector';

/** Midnight Frost 2026 runs until 20 January 2027; accounts made before it ends took part. */
const FROST_2026_END = Date.UTC(2027, 0, 21);
/** Everyone who joined this server in its first year (2026). Never granted again. */
const FOUNDERS_END = Date.UTC(2027, 0, 1);

/** Badges are derived from the profile itself: nothing is earned, stored or bought. */
export function profileBadges(user: Pick<User, 'isAdmin' | 'createdAt' | 'homeInstance'> & { cosmetics?: User['cosmetics'] }): { id: BadgeId; year?: number }[] {
  const badges: { id: BadgeId; year?: number }[] = [];
  if (user.isAdmin && !user.homeInstance) badges.push({ id: 'admin' });
  if (!user.homeInstance && user.createdAt > 0 && user.createdAt < FOUNDERS_END) badges.push({ id: 'founder' });
  if (user.createdAt > 0) badges.push({ id: 'since', year: new Date(user.createdAt).getUTCFullYear() });
  if (user.createdAt > 0 && user.createdAt < FROST_2026_END) badges.push({ id: 'frost' });
  const cosmetics = user.cosmetics as Record<string, unknown> | null | undefined;
  if (cosmetics && COSMETIC_SLOTS.some(slot => isPremiumCosmetic(slot, cosmetics[slot]))) badges.push({ id: 'collector' });
  return badges;
}

const ICONS: Record<BadgeId, string> = {
  admin: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z',
  founder: 'M4 20h16M6 20V10l6-6 6 6v10M10 20v-5h4v5',
  since: 'M7 3v3M17 3v3M4 9h16M5 6h14v14H5z',
  frost: 'M12 2v20M4.9 7l14.2 10M19.1 7L4.9 17M9 4l3 3 3-3M9 20l3-3 3 3',
  collector: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7L12 3z',
};

export function ProfileBadges({ user, className = '' }: { user: Parameters<typeof profileBadges>[0]; className?: string }) {
  const { t } = useTranslation('social');
  const badges = profileBadges(user);
  if (badges.length === 0) return null;
  return (
    <ul className={`profile-badges flex flex-wrap gap-1.5 ${className}`} aria-label={t('profile.badges.label')}>
      {badges.map(badge => (
        <li key={badge.id} data-badge={badge.id}
          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-txt-secondary">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d={ICONS[badge.id]} />
          </svg>
          {t(`profile.badges.${badge.id}`, { year: badge.year })}
        </li>
      ))}
    </ul>
  );
}
