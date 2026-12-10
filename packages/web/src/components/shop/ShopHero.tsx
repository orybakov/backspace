import { useTranslation } from 'react-i18next';
import { readCosmetics, type CatalogCollectionEntry, type User } from '@backspace/shared';
import { Avatar } from '../ui/Avatar';

interface Props {
  collection: CatalogCollectionEntry;
  user: User;
  ownedCount: number;
  totalCount: number;
  claiming: boolean;
  onClaimCollection: () => void;
  onTryCollection: () => void;
  onEquipCollection: () => void;
}

export function ShopHero({ collection, user, ownedCount, totalCount, claiming, onClaimCollection, onTryCollection, onEquipCollection }: Props) {
  const { t } = useTranslation('settings');
  const complete = ownedCount === totalCount;
  return <header className="shop-hero" data-collection={collection.theme} data-premium={collection.tier === 'collector' || undefined}>
    <div className="space-y-3 min-w-0">
      <span className="shop-badge">{t(collection.tier === 'collector' ? 'shop.collector' : 'shop.free')}</span>
      <h2>{collection.title}</h2>
      <p>{t('shop.progress', { owned: ownedCount, total: totalCount })}</p>
      <div className="shop-actions">
        <button type="button" className="shop-btn-primary" disabled={claiming} onClick={complete ? onEquipCollection : onClaimCollection}>{t(complete ? 'shop.equipSet' : 'shop.claimSet')}</button>
        <button type="button" disabled={claiming} onClick={onTryCollection}>{t('shop.trySet')}</button>
      </div>
    </div>
    <div className="shop-hero-avatar"><Avatar user={{ ...user, cosmetics: readCosmetics(collection.items) }} src={user.avatar} name={user.displayName || user.username} size={104} /></div>
  </header>;
}
