import { useTranslation } from 'react-i18next';
import { readCosmetics, type CatalogCollectionEntry, type User } from '@backspace/shared';
import { Avatar } from '../ui/Avatar';
import { resolveCollectionPalette, isCatalogImageUrl } from '../../utils/shopCatalog';

export function collectionDisplayTitle(collection: CatalogCollectionEntry, lang: string) {
  return collection.i18n?.[lang]?.title ?? collection.i18n?.[lang.split('-')[0] ?? '']?.title ?? collection.title;
}

interface Props {
  collection: CatalogCollectionEntry;
  user: User;
  ownedCount: number;
  totalCount: number;
  claiming: boolean;
  claimableCollection: boolean;
  onClaimCollection: () => void;
  onTryCollection: () => void;
  onEquipCollection: () => void;
}

export function ShopHero({ collection, user, ownedCount, totalCount, claiming, claimableCollection, onClaimCollection, onTryCollection, onEquipCollection }: Props) {
  const { t, i18n } = useTranslation('settings');
  const complete = totalCount > 0 && ownedCount === totalCount;
  const palette = resolveCollectionPalette(collection.theme);
  const heroUrl = collection.heroAssetUrl;
  const dynamic = !collection.renderSpec?.builtinCss && !!palette;
  const style = dynamic && palette ? { background: `linear-gradient(95deg, rgba(10,12,20,0.95) 0%, rgba(10,12,20,0.78) 54%, rgba(10,12,20,0.28) 100%), ${isCatalogImageUrl(heroUrl) ? `url(${JSON.stringify(heroUrl)}) center / cover no-repeat, ` : ''}${palette.gradient}` } : undefined;
  return <header className="shop-hero" data-collection={collection.theme} data-premium={collection.tier === 'collector' || undefined} style={style}>
    <div className="shop-hero-copy">
      <span className="shop-badge shop-hero-eyebrow">{t(collection.tier === 'collector' ? 'shop.collector' : !claimableCollection || collection.availability !== 'free' ? 'shop.exclusive' : 'shop.free')}</span>
      <h2>{collectionDisplayTitle(collection, i18n.resolvedLanguage ?? i18n.language)}</h2>
      {(collection.i18n?.[i18n.resolvedLanguage ?? i18n.language]?.summary ?? collection.summary) && <p>{collection.i18n?.[i18n.resolvedLanguage ?? i18n.language]?.summary ?? collection.summary}</p>}
      <div className="shop-actions">
        <button type="button" className="shop-btn-primary" disabled={claiming || (!complete && !claimableCollection)} onClick={complete ? onEquipCollection : onClaimCollection}>{t(complete ? 'shop.equipSet' : 'shop.claimSet')}</button>
        <button type="button" disabled={claiming} onClick={onTryCollection}>{t('shop.trySet')}</button>
        <span className="shop-badge shop-hero-progress">{t('shop.progress', { owned: ownedCount, total: totalCount })}</span>
      </div>
    </div>
    <div className="shop-hero-avatar"><Avatar user={{ ...user, cosmetics: readCosmetics(collection.items) }} src={user.avatar} name={user.displayName || user.username} size={104} /></div>
  </header>;
}
