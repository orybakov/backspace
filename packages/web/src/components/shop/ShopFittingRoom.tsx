import { useTranslation } from 'react-i18next';
import { COSMETIC_SLOTS, equippedItemKeys, readCosmetics, type CatalogSlot, type User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { profilePresentation } from '../../utils/profilePresentation';
import { buildCosmeticEquipmentPatch, formatCatalogItemDisplayTitle, formatCatalogItemTitle } from '../../utils/shopCatalog';
import { Avatar } from '../ui/Avatar';
import { SpaceTagChip } from '../ui/SpaceTagChip';
import { CosmeticEmptyThumb, CosmeticPreviewThumb } from './CosmeticPreviewThumb';

export type ShopDraft = Partial<Record<CatalogSlot, string | null>>;
const slots = [...COSMETIC_SLOTS, 'sound'] as const;
export function previewCosmetics(user: User, draft: ShopDraft) {
  return readCosmetics({ ...readCosmetics(user.cosmetics), ...draft });
}

function canApplyDraft(user: User, draft: ShopDraft) {
  const alreadyEquipped = equippedItemKeys(user.cosmetics);
  const { items, archivedItems, claimedKeys } = useShopStore.getState();
  return equippedItemKeys(previewCosmetics(user, draft)).filter(key => !alreadyEquipped.includes(key)).every(key => {
    const item = [...items, ...archivedItems].find(entry => entry.key === key && entry.scope !== 'space');
    return !!item && (claimedKeys.includes(key) || items.some(entry => entry.key === key && entry.scope !== 'space' && entry.availability === 'free'));
  });
}

export async function applyShopDraft(user: User, draft: ShopDraft) {
  const token = useAuthStore.getState().token;
  const latest = () => {
    const current = useAuthStore.getState().user;
    if (current?.id !== user.id || useAuthStore.getState().token !== token) throw new Error('Session changed');
    return current;
  };
  const current = latest();
  const alreadyEquipped = equippedItemKeys(current.cosmetics);
  const keys = equippedItemKeys(previewCosmetics(current, draft)).filter(key => !alreadyEquipped.includes(key));
  if (!canApplyDraft(current, draft)) throw new Error('Unowned or unavailable cosmetic');
  for (const key of keys) {
    if (!useShopStore.getState().claimedKeys.includes(key)) await useShopStore.getState().claimItem(key);
    latest();
  }
  await useAuthStore.getState().updateProfile({ cosmetics: buildCosmeticEquipmentPatch(latest().cosmetics, draft) });
}

export function ShopProfilePreview({ user, showChat = false }: { user: User; showChat?: boolean }) {
  const { t } = useTranslation('settings');
  const presentation = profilePresentation(user);
  const cosmetics = readCosmetics(user.cosmetics);
  const name = user.displayName || user.username;
  const bannerStyle = user.banner ? { backgroundImage: `url(${JSON.stringify(/^(?:https?:|\/)/.test(user.banner) ? user.banner : `/api/uploads/${user.banner}`)})`, backgroundPosition: 'center', backgroundSize: 'cover' } : { background: presentation.banner ?? undefined };
  return <>
    <div className={`shop-profile glass-modal relative rounded-xl overflow-hidden ${presentation.className}`} style={presentation.style}>
      <span aria-hidden="true" className="cosmetic-fx"><i /></span><div className="neon-banner h-20" style={bannerStyle} />
      <div className="relative px-4 pb-4"><Avatar user={user} src={user.avatar} name={name} size={80} status={user.status} profileFrame={presentation.frame} className="mt-[-40px] mb-3" />
        <div className="profile-name font-semibold">{name} <SpaceTagChip tag={cosmetics?.tag} /></div><div className="text-sm text-txt-tertiary">@{user.username}</div>
        <p className="border-t border-white/10 mt-3 pt-3 text-sm whitespace-pre-wrap break-words">{user.bio || t('shop.previewBio')}</p>
      </div>
    </div>
    {showChat && <><h3>{t('shop.miniPreviews')}</h3><small>{t('shop.inChat')}</small><div className="shop-mini-row"><Avatar user={user} src={user.avatar} name={name} size={32} /><div><strong data-cosmetic-name={cosmetics?.name}>{name}</strong><div>{t('shop.wardrobeChatSample')}</div></div></div><small>{t('shop.inVoice')}</small></>}
    <div className="shop-mini-row" data-plate={cosmetics?.plate}><Avatar user={user} src={user.avatar} name={name} size={28} /><strong className="truncate" data-cosmetic-name={cosmetics?.name}>{name}</strong><span className="shop-voice-status" aria-label={t('shop.inVoice')}>◉ ♫</span></div>
  </>;
}

interface Props {
  user: User;
  draft: ShopDraft;
  busy: boolean;
  mobile?: boolean;
  onApply: () => void;
  onReset: () => void;
  onClear: () => void;
  onClose?: () => void;
}

export function ShopFittingRoom({ user, draft, busy, onApply, onReset, onClear, onClose }: Props) {
  const { t, i18n } = useTranslation('settings');
  const items = useShopStore(state => state.items);
  const archived = useShopStore(state => state.archivedItems);
  const cosmetics = previewCosmetics(user, draft);
  const preview = { ...user, cosmetics };
  const saved = readCosmetics(user.cosmetics);
  const changedSlots = slots.filter(slot => (saved?.[slot] ?? null) !== (cosmetics?.[slot] ?? null));
  const dirty = changedSlots.length > 0;
  const available = canApplyDraft(user, draft);
  return <aside className="shop-fitting" aria-label={t('shop.fitting')}>
    <header className="shop-fitting-header"><h2>{t('shop.fitting')}</h2>{dirty && <span className="shop-badge shop-badge--equipped">{t('shop.draftCount', { changed: changedSlots.length })}</span>}{onClose && <button type="button" aria-label={t('shop.collapse')} onClick={onClose}>×</button>}</header>
    <ShopProfilePreview user={preview} />
    <ul className="shop-slots">{slots.map(slot => {
      const id = cosmetics?.[slot];
      const item = [...items, ...archived].find(entry => entry.key === `${slot}:${id}` && entry.scope !== 'space');
      return <li key={slot} className={changedSlots.includes(slot) ? 'is-draft' : undefined}>{item ? <CosmeticPreviewThumb item={item} user={preview} size="sm" /> : <CosmeticEmptyThumb size="sm" />}<span>{t(`shop.${slot}`)}</span><strong>{item ? formatCatalogItemDisplayTitle(item, t, i18n.resolvedLanguage ?? i18n.language) : id ? formatCatalogItemTitle(id) : t(slot === 'sound' ? 'shop.standard' : 'shop.none')}</strong></li>;
    })}</ul>
    <div className="shop-actions shop-fitting-actions"><button type="button" className="shop-btn-primary" disabled={busy || !dirty || !available} title={!available ? t('shop.exclusive') : undefined} onClick={onApply}>{t('shop.apply')}</button><button type="button" disabled={busy || !Object.keys(draft).length} onClick={onReset}>{t('shop.reset')}</button><button type="button" disabled={busy || !slots.some(slot => cosmetics?.[slot])} onClick={onClear}>{t('shop.clear')}</button></div>
  </aside>;
}
