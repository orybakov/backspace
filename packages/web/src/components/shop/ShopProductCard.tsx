import { useTranslation } from 'react-i18next';
import type { CatalogItem, User } from '@backspace/shared';
import type { CSSProperties } from 'react';
import { resolveCollectionPalette, formatCatalogItemDisplayTitle, resolveIsCollector } from '../../utils/shopCatalog';
import { CosmeticPreviewThumb } from './CosmeticPreviewThumb';

interface Props {
  item: CatalogItem;
  user: User;
  owned: boolean;
  equipped: boolean;
  previewing: boolean;
  claiming: boolean;
  mutationBlocked?: boolean;
  onPreview: () => void;
  onClaim: () => void;
  onToggleEquip: () => void;
}

export function ShopProductCard({ item, user, owned, equipped, previewing, claiming, mutationBlocked, onPreview, onClaim, onToggleEquip }: Props) {
  const { t, i18n } = useTranslation('settings');
  const title = formatCatalogItemDisplayTitle(item, t, i18n.resolvedLanguage ?? i18n.language);
  const palette = resolveCollectionPalette(item.collectionTheme);
  return <article className={`shop-card${previewing ? ' is-previewing' : ''}`} aria-label={title} data-collection={item.collectionTheme ?? undefined} data-premium={resolveIsCollector(item.slot, item.id) || undefined} style={palette ? { '--shop-glow': `${palette.accent}24` } as CSSProperties : undefined}>
    <header className="shop-card-header">{equipped ? <span className="shop-badge shop-badge--equipped">{t('shop.equipped')}</span> : owned ? <span className="shop-owned-mark" role="img" title={t('shop.owned')} aria-label={t('shop.owned')}>✓</span> : item.availability !== 'free' ? <span className="shop-badge">{t('shop.exclusive')}</span> : null}</header>
    <div className="shop-card-preview"><CosmeticPreviewThumb item={item} user={user} size="lg" showListen /></div>
    <footer className="shop-card-footer">
      <div className="shop-card-footer-info"><strong>{title}</strong><small>{t(`shop.${item.slot}`)}</small></div>
      <div className="shop-card-footer-actions shop-actions"><button type="button" aria-pressed={previewing} disabled={claiming} onClick={onPreview}>{t(previewing ? 'shop.removePreview' : 'shop.try')}</button><button type="button" className="shop-btn-primary" disabled={claiming || mutationBlocked || (!owned && item.availability !== 'free')} onClick={owned ? onToggleEquip : onClaim}>{t(owned ? equipped ? 'shop.unequip' : 'shop.equip' : 'shop.claim')}</button></div>
    </footer>
  </article>;
}
