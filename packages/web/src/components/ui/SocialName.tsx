import type { User } from '@backspace/shared';
import { useShopStore } from '../../stores/shopStore';
import { nameStyleProps, profilePresentation } from '../../utils/profilePresentation';
import { resolveCatalogItem } from '../../utils/shopCatalog';
import { SpaceTagChip } from './SpaceTagChip';

/** Use the same plate precedence as the signed-in user's sidebar row. */
export function useSocialPresentation(user: User) {
  useShopStore(s => s.items);
  useShopStore(s => s.archivedItems);
  const { style, frame, legacyNameClass, banner } = profilePresentation(user);
  const plate = resolveCatalogItem('plate', user.cosmetics?.plate);
  return {
    frame,
    banner,
    surface: {
      'data-plate': plate?.id,
      'data-social-themed': plate || style.background ? '' : undefined,
      style: plate ? { ...style, background: undefined } : style,
    },
    legacyNameClass,
  };
}

/** Style just the visible label, never the handle, presence or card actions. */
export function SocialName({ user, name, className }: {
  user: Pick<User, 'cosmetics' | 'accentColor'>;
  name: string;
  className: string;
}) {
  return (
    <span className="flex items-center gap-[5px] min-w-0 max-w-full">
      <span {...nameStyleProps(user)} title={name} className={`profile-name min-w-0 truncate ${className}`}>
        {name}
      </span>
      <SpaceTagChip tag={user.cosmetics?.tag} />
    </span>
  );
}
