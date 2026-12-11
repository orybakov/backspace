import { useEffect, useState } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { useShopStore } from '../../../stores/shopStore';
import { useUIStore } from '../../../stores/uiStore';
import { ShopWardrobe } from '../../shop/ShopWardrobe';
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
  const { t } = useTranslation('settings');
  const inRouter = useInRouterContext();
  const loadedForUserId = useShopStore(s => s.loadedForUserId);
  const loading = useShopStore(s => s.loading);
  const error = useShopStore(s => s.error);
  const catalogError = useShopStore(s => s.catalogError);
  const catalogLoading = useShopStore(s => s.catalogLoading);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (useShopStore.getState().error) useShopStore.getState().invalidate();
    void useShopStore.getState().fetchCatalog();
  }, [user.id]);
  useEffect(() => {
    const shop = useShopStore.getState();
    if (useAuthStore.getState().token && !loading && !error && loadedForUserId !== user.id) void shop.fetchInventory(user.id);
  }, [user.id, loadedForUserId, loading, error]);
  return <section className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-3">
    <h2 className="text-sm font-semibold">{t('inventory.title')}</h2>
    <p className="text-xs text-txt-secondary">{t('inventory.hint')}</p>
    <ShopWardrobe key={user.id} user={user} mode="compact" busy={busy} setBusy={setBusy} />
    {(loading || catalogLoading || error || catalogError) && <p role="status" className="text-xs flex items-center gap-2"><span>{t(error || catalogError ? 'shop.error' : 'shop.loading')}</span>{((error && !loading) || (catalogError && !catalogLoading)) && <button type="button" className="underline text-txt-primary" onClick={() => {
      const shop = useShopStore.getState();
      if (error) void shop.fetchInventory(user.id);
      if (catalogError) void shop.fetchCatalog(true);
    }}>{t('shop.retry')}</button>}</p>}
    {inRouter ? <RoutedShopButton /> : <OpenShopButton />}
    <SpaceTagPicker user={user} busy={busy} setBusy={setBusy} />
    <JoinSoundPicker user={user} busy={busy} setBusy={setBusy} />
  </section>;
}
