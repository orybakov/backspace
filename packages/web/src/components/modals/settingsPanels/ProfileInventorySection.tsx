import { useEffect, useState } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { readCosmetics, type CatalogItem, type User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { useShopStore } from '../../../stores/shopStore';
import { useUIStore } from '../../../stores/uiStore';
import { buildCosmeticEquipmentPatch, formatCatalogItemDisplayTitle } from '../../../utils/shopCatalog';
import { describeError } from '../../../i18n/errors';
import { markFeatureSeen } from '../../ui/NewBadge';
import { JoinSoundPicker, SpaceTagPicker } from './ProfileCosmeticPickers';

function OpenShopButton({ navigate }: { navigate?: () => void }) {
  const { t } = useTranslation('settings');
  return <button type="button" className="rounded-md bg-accent-primary px-4 py-2 text-sm font-semibold text-white" onClick={() => {
    const ui = useUIStore.getState();
    markFeatureSeen('shop-nav');
    ui.closeModal();
    if (ui.isMobile) ui.pushMobileScreen('shop');
    else navigate?.();
  }}>{t('inventory.openShop')}</button>;
}

function RoutedShopButton() {
  const navigate = useNavigate();
  return <OpenShopButton navigate={() => navigate('/shop')} />;
}

export function ProfileInventorySection({ user }: { user: User }) {
  const { t, i18n } = useTranslation('settings');
  const inRouter = useInRouterContext();
  const catalogItems = useShopStore(s => s.items);
  const archivedItems = useShopStore(s => s.archivedItems);
  const claimedKeys = useShopStore(s => s.claimedKeys);
  const loadedForUserId = useShopStore(s => s.loadedForUserId);
  const loading = useShopStore(s => s.loading);
  const error = useShopStore(s => s.error);
  const catalogError = useShopStore(s => s.catalogError);
  const catalogLoading = useShopStore(s => s.catalogLoading);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (useShopStore.getState().error) useShopStore.getState().invalidate();
    void useShopStore.getState().fetchCatalog();
  }, [user.id]);
  useEffect(() => {
    const shop = useShopStore.getState();
    if (useAuthStore.getState().token && !loading && !error && loadedForUserId !== user.id) void shop.fetchInventory(user.id);
  }, [user.id, loadedForUserId, loading, error]);
  const equipped = readCosmetics(user.cosmetics);
  const items = [...catalogItems, ...archivedItems].filter(item => item.scope !== 'space' && item.slot !== 'sound' &&
    (equipped?.[item.slot] === item.id || claimedKeys.includes(item.key)));
  async function toggle(item: CatalogItem) {
    const auth = useAuthStore.getState();
    if (auth.user?.id !== user.id) return;
    const current = readCosmetics(auth.user.cosmetics);
    setBusy(true);
    setFeedback('');
    try {
      await auth.updateProfile({
        cosmetics: buildCosmeticEquipmentPatch(auth.user.cosmetics, {
          [item.slot]: current?.[item.slot] === item.id ? null : item.id,
        }),
      });
    } catch (err) { setFeedback(describeError(err)); }
    finally { setBusy(false); }
  }
  return <section className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-3">
    <h2 className="text-sm font-semibold">{t('inventory.title')}</h2>
    <p className="text-xs text-txt-secondary">{t('inventory.hint')}</p>
    <div className="flex flex-wrap gap-2">
      {items.map(item => <button key={item.key} type="button" disabled={busy} aria-pressed={equipped?.[item.slot] === item.id}
        className={`rounded-full border px-3 py-1 text-xs ${equipped?.[item.slot] === item.id ? 'border-accent-primary bg-accent-primary/15' : 'border-white/10'}`}
        onClick={() => void toggle(item)}>{t(`shop.${item.slot}`)} · {formatCatalogItemDisplayTitle(item, t, i18n.language)} {equipped?.[item.slot] === item.id && '✓'}</button>)}
    </div>
    {!items.length && !loading && !catalogLoading && !error && !catalogError && <p className="text-xs text-txt-secondary">{t('inventory.empty')}</p>}
    {(loading || catalogLoading || error || catalogError || feedback) && <p role="status" className="text-xs flex items-center gap-2"><span>{feedback || t(error || catalogError ? 'shop.error' : 'shop.loading')}</span>{((error && !loading) || (catalogError && !catalogLoading)) && <button type="button" className="underline text-txt-primary" onClick={() => {
      const shop = useShopStore.getState();
      if (error) void shop.fetchInventory(user.id);
      if (catalogError) void shop.fetchCatalog(true);
    }}>{t('shop.retry')}</button>}</p>}
    {inRouter ? <RoutedShopButton /> : <OpenShopButton />}
    <SpaceTagPicker user={user} busy={busy} setBusy={setBusy} />
    <JoinSoundPicker user={user} busy={busy} setBusy={setBusy} />
  </section>;
}
