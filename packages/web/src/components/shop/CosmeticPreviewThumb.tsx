import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { readCosmetics, type CatalogItem, type User } from '@backspace/shared';
import { Avatar } from '../ui/Avatar';
import { cosmeticRenderIdentity, isCatalogImageUrl, resolveCollectionPalette, resolveIsCollector, resolveJoinSoundUrl } from '../../utils/shopCatalog';
import '../../styles/shop.css';

type ThumbSize = 'sm' | 'md' | 'lg';

export function CosmeticEmptyThumb({ size }: { size: ThumbSize }) {
  return <span className={`shop-thumb shop-thumb--${size} shop-empty-thumb`} aria-hidden="true">⊘</span>;
}

export function CosmeticPreviewThumb({ item, user, size, showListen = false, onListen }: { item: CatalogItem; user: User; size: ThumbSize; showListen?: boolean; onListen?: () => void }) {
  const { t } = useTranslation('settings');
  const [failedPreview, setFailedPreview] = useState<string>();
  const name = user.displayName || user.username;
  const sample = { ...user, cosmetics: readCosmetics({ [item.slot]: item.id }) };
  const palette = resolveCollectionPalette(item.collectionTheme);
  const premium = resolveIsCollector(item.slot, item.id);
  const identity = cosmeticRenderIdentity(item) ?? item.collectionTheme;
  const dynamic = !item.renderSpec?.builtinCss;
  const previewUrl = item.renderSpec?.previewUrl ?? item.renderSpec?.assetUrl;
  const showImage = dynamic && isCatalogImageUrl(previewUrl) && failedPreview !== previewUrl;
  const avatarSize = size === 'sm' ? 32 : size === 'md' ? 54 : 84;
  const miniSize = size === 'sm' ? 14 : size === 'md' ? 22 : 32;
  const listen = () => {
    if (onListen) { onListen(); return; }
    const url = resolveJoinSoundUrl(item.id);
    void import('../../audio/AudioManager').then(({ AudioManager }) => AudioManager.getInstance().playSound(`join_${item.id}`, { url })).catch(() => {});
  };
  return <span className={`shop-thumb shop-thumb--${size}${dynamic && !showImage ? ' shop-thumb--fallback' : ''}`} style={palette ? { '--thumb-accent': palette.accent, '--thumb-gradient': palette.gradient } as CSSProperties : undefined}>
    {showImage ? <img src={previewUrl} alt="" loading="lazy" onError={() => setFailedPreview(previewUrl)} /> : <>
      {item.slot === 'avatar' && <Avatar user={sample} src={user.avatar} name={name} size={avatarSize} />}
      {(item.slot === 'effect' || item.slot === 'frame') && <span className={`shop-mini-profile profile-surface cosmetic-${item.slot} ${identity}-${item.slot} ${premium && (item.slot !== 'effect' || item.renderSpec?.builtinCss || item.renderSpec?.effectMode === 'particles') ? `premium-${item.slot}` : ''}`}>
        <span aria-hidden="true" className="cosmetic-fx"><i /></span><span className="neon-banner" />
        <span className="shop-mini-profile-body"><Avatar user={sample} src={user.avatar} name={name} size={miniSize} /><span className="truncate">{name}</span></span>
      </span>}
      {item.slot === 'plate' && <span className="shop-plate-sample" data-plate={item.id}><Avatar user={sample} src={user.avatar} name={name} size={miniSize} /><span className="truncate">{name}</span></span>}
      {item.slot === 'name' && <strong className="shop-name-sample" data-cosmetic-name={item.id}>{name}</strong>}
      {item.slot === 'sound' && <span className="shop-sound" aria-hidden="true">♫</span>}
    </>}
    {item.slot === 'sound' && showListen && <button type="button" onClick={listen}>{t('shop.listen')}</button>}
  </span>;
}
