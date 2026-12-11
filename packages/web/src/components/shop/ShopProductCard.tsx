import { useTranslation } from 'react-i18next';
import { readCosmetics, type CatalogItem, type User } from '@backspace/shared';
import { useState, type CSSProperties } from 'react';
import { Avatar } from '../ui/Avatar';
import { resolveCollectionPalette, formatCatalogItemDisplayTitle, resolveJoinSoundUrl, isCatalogImageUrl, cosmeticRenderIdentity, resolveIsCollector } from '../../utils/shopCatalog';
import '../../styles/shop.css';

interface Props {
  item: CatalogItem;
  user: User;
  owned: boolean;
  equipped: boolean;
  previewing: boolean;
  claiming: boolean;
  onPreview: () => void;
  onClaim: () => void;
  onToggleEquip: () => void;
}

export function ShopProductCard({ item, user, owned, equipped, previewing, claiming, onPreview, onClaim, onToggleEquip }: Props) {
  const { t, i18n } = useTranslation('settings');
  const [failedPreview, setFailedPreview] = useState<string>();
  const name = user.displayName || user.username;
  const title = formatCatalogItemDisplayTitle(item, t, i18n.resolvedLanguage ?? i18n.language);
  const status = t(equipped ? 'shop.equipped' : owned ? 'shop.owned' : item.availability === 'free' ? 'shop.free' : 'shop.exclusive');
  const premium = resolveIsCollector(item.slot, item.id);
  const theme = item.collectionTheme;
  const renderIdentity = cosmeticRenderIdentity(item) ?? theme;
  const palette = resolveCollectionPalette(theme);
  const sample = { ...user, cosmetics: readCosmetics({ [item.slot]: item.id }) };
  const dynamic = !item.renderSpec?.builtinCss;
  const previewUrl = item.renderSpec?.previewUrl ?? item.renderSpec?.assetUrl;
  const showPreview = dynamic && isCatalogImageUrl(previewUrl) && failedPreview !== previewUrl;
  const listen = () => {
    const url = resolveJoinSoundUrl(item.id);
    void import('../../audio/AudioManager').then(({ AudioManager }) => AudioManager.getInstance().playSound(`join_${item.id}`, { url })).catch(() => {});
  };
  return <article className="shop-card" aria-label={title} data-collection={theme ?? undefined} data-premium={premium || undefined} style={palette ? { '--shop-glow': `${palette.accent}48` } as CSSProperties : undefined}>
    <header className="shop-card-header"><small>{t(`shop.${item.slot}`)}{item.collectionTitle && ` · ${item.collectionTitle}`}</small><span className="shop-badge">{status}</span></header>
    <div className="shop-card-preview" style={dynamic && palette ? { background: palette.gradient } : undefined}>
      {showPreview && item.slot !== 'sound' ? <img src={previewUrl} alt="" loading="lazy" className="max-w-full max-h-[116px] object-contain" onError={() => setFailedPreview(previewUrl)} /> : <>
      {item.slot === 'avatar' && <Avatar user={sample} src={user.avatar} name={name} size={84} />}
      {(item.slot === 'effect' || item.slot === 'frame') && <div className={`shop-mini-profile profile-surface cosmetic-${item.slot} ${renderIdentity}-${item.slot} ${premium && (item.slot !== 'effect' || item.renderSpec?.builtinCss || item.renderSpec?.effectMode === 'particles') ? `premium-${item.slot}` : ''}`}>
        <span aria-hidden="true" className="cosmetic-fx"><i /></span><div className="neon-banner h-12" />
        <div className="relative px-3 pb-3"><Avatar user={sample} src={user.avatar} name={name} size={32} className="-mt-4" /><div className="truncate">{name}</div></div>
      </div>}
      {item.slot === 'plate' && <div className="w-full max-w-[212px] h-[42px] rounded-lg px-3 flex items-center gap-2" data-plate={item.id}><Avatar user={sample} src={user.avatar} name={name} size={26} /><span className="truncate">{name}</span></div>}
      {item.slot === 'name' && <strong className="shop-name-sample" data-cosmetic-name={item.id}>{name}</strong>}
      {item.slot === 'sound' && <div className="shop-sound"><span aria-hidden="true">♫</span><button type="button" onClick={listen}>{t('shop.listen')}</button></div>}
      </>}
    </div>
    <footer className="shop-card-footer">
      <div className="shop-card-footer-info"><div><strong>{title}</strong><small>{status}</small></div></div>
      <div className="shop-card-footer-actions"><div className="shop-actions"><button type="button" aria-pressed={previewing} disabled={claiming} onClick={onPreview}>{t(previewing ? 'shop.removePreview' : 'shop.try')}</button><button type="button" disabled={claiming || (!owned && item.availability !== 'free')} onClick={owned ? onToggleEquip : onClaim}>{t(owned ? equipped ? 'shop.unequip' : 'shop.equip' : 'shop.claim')}</button></div></div>
    </footer>
  </article>;
}
