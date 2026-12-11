import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COSMETIC_SLOTS, equippedItemKeys, readCosmetics, type CatalogSlot, type User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { profilePresentation } from '../../utils/profilePresentation';
import { buildCosmeticEquipmentPatch, formatCatalogItemDisplayTitle, formatCatalogItemTitle, resolveCatalogItem } from '../../utils/shopCatalog';
import { Avatar } from '../ui/Avatar';
import { SpaceTagChip } from '../ui/SpaceTagChip';

export type ShopDraft = Partial<Record<CatalogSlot, string | null>>;
export function previewCosmetics(user: User, draft: ShopDraft) {
  return readCosmetics({ ...readCosmetics(user.cosmetics), ...draft });
}

export async function applyShopDraft(user: User, draft: ShopDraft) {
  const latest = () => {
    const current = useAuthStore.getState().user;
    if (current?.id !== user.id) throw new Error('Session changed');
    return current;
  };
  const keys = equippedItemKeys(previewCosmetics(latest(), draft));
  const { items, claimedKeys } = useShopStore.getState();
  if (keys.some(key => !claimedKeys.includes(key) && items.find(item => item.key === key)?.availability !== 'free')) {
    throw new Error('Unowned or unavailable cosmetic');
  }
  for (const key of keys) {
    if (useShopStore.getState().claimedKeys.includes(key)) continue;
    if (useShopStore.getState().items.find(item => item.key === key && item.scope !== 'space')?.availability === 'free') await useShopStore.getState().claimItem(key);
    latest();
  }
  const current = latest();
  await useAuthStore.getState().updateProfile({ cosmetics: buildCosmeticEquipmentPatch(current.cosmetics, draft) });
}

interface Props {
  user: User;
  draft: ShopDraft;
  busy: boolean;
  mobile?: boolean;
  onApply: () => void;
  onReset: () => void;
  onClear: () => void;
}

export function ShopFittingRoom({ user, draft, busy, mobile, onApply, onReset, onClear }: Props) {
  const { t, i18n } = useTranslation('settings');
  const catalog = useShopStore(state => state.items);
  const [collapsed, setCollapsed] = useState(false);
  const cosmetics = previewCosmetics(user, draft);
  const preview = { ...user, cosmetics };
  const presentation = profilePresentation(preview);
  const name = user.displayName || user.username;
  const dirty = Object.keys(draft).length > 0;
  const bannerStyle = user.banner ? { backgroundImage: `url(${JSON.stringify(/^(?:https?:|\/)/.test(user.banner) ? user.banner : `/api/uploads/${user.banner}`)})`, backgroundPosition: 'center', backgroundSize: 'cover' } : { background: presentation.banner ?? undefined };
  return <aside className="shop-fitting" aria-label={t('shop.fitting')}>
    <h2>{t('shop.fitting')}</h2>
    {mobile && <button type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{t(collapsed ? 'shop.expand' : 'shop.collapse')}</button>}
    {(!mobile || !collapsed) && <>
      <div className={`shop-profile glass-modal relative rounded-xl overflow-hidden ${presentation.className}`} style={presentation.style}>
        <span aria-hidden="true" className="cosmetic-fx"><i /></span><div className="neon-banner h-20" style={bannerStyle} />
        <div className="relative px-4 pb-4"><Avatar user={preview} src={user.avatar} name={name} size={80} status={user.status} profileFrame={presentation.frame} className="mt-[-40px] mb-3" />
          <div className="profile-name font-semibold">{name} <SpaceTagChip tag={cosmetics?.tag} /></div><div className="text-sm text-txt-tertiary">@{user.username}</div>
          <p className="border-t border-white/10 mt-3 pt-3 text-sm whitespace-pre-wrap break-words">{user.bio || t('shop.previewBio')}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-lg px-3 py-2" data-plate={cosmetics?.plate}><Avatar user={preview} src={user.avatar} name={name} size={32} /><span className="truncate" data-cosmetic-name={cosmetics?.name}>{name}</span></div>
      <ul className="shop-slots">{([...COSMETIC_SLOTS, 'sound'] as const).map(slot => {
        const id = cosmetics?.[slot];
        const item = catalog.find(entry => entry.key === `${slot}:${id}` && entry.scope !== 'space') ?? resolveCatalogItem(slot, id);
        return <li key={slot}><span>{t(`shop.${slot}`)}</span><strong>{item ? formatCatalogItemDisplayTitle(item, t, i18n.resolvedLanguage ?? i18n.language) : id ? formatCatalogItemTitle(id) : t('shop.none')}</strong></li>;
      })}</ul>
      <div className="shop-actions"><button type="button" className="shop-btn-primary" disabled={busy || !dirty} onClick={onApply}>{t('shop.apply')}</button><button type="button" disabled={busy || !dirty} onClick={onReset}>{t('shop.reset')}</button><button type="button" disabled={busy || !COSMETIC_SLOTS.some(slot => cosmetics?.[slot])} onClick={onClear}>{t('shop.clear')}</button></div>
    </>}
  </aside>;
}
