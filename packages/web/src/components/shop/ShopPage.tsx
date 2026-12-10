import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type CatalogItem, type User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS, COSMETIC_SLOTS, collectionOwnedCount, filterCatalogItems, readCosmetics, type ShopCategoryFilter } from '../../utils/shopCatalog';
import { ShopHero } from './ShopHero';
import { ShopProductCard } from './ShopProductCard';
import { applyShopDraft, ShopFittingRoom, type ShopDraft } from './ShopFittingRoom';
import '../../styles/shop.css';

export function ShopPage({ mobile = false }: { mobile?: boolean }) {
  const user = useAuthStore(state => state.user);
  return user ? <ShopContent key={user.id} user={user} mobile={mobile} /> : null;
}

function ShopContent({ user, mobile }: { user: User; mobile: boolean }) {
  const { t } = useTranslation('settings');
  const shop = useShopStore();
  const [collectionTheme, setCollection] = useState('all');
  const [category, setCategory] = useState<ShopCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [draft, setDraft] = useState<ShopDraft>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (useShopStore.getState().error) useShopStore.getState().invalidate();
  }, [user.id]);
  useEffect(() => {
    if (!shop.loading && !shop.error && shop.loadedForUserId !== user.id) void useShopStore.getState().fetchInventory(user.id);
  }, [user.id, shop.loadedForUserId, shop.loading, shop.error]);
  const owned = new Set(shop.claimedKeys);
  const collection = COSMETIC_CATALOG_COLLECTIONS.find(set => set.theme === collectionTheme) ?? COSMETIC_CATALOG_COLLECTIONS[0]!;
  const items = filterCatalogItems({ items: COSMETIC_CATALOG_ITEMS, category, collectionTheme, query, ownedSet: owned, onlyOwned });
  const saved = readCosmetics(user.cosmetics);
  const pending = busy || shop.loading || shop.claimingKey !== null;
  const changeDraft = (value: ShopDraft) => { setDraft(value); setFeedback(''); };
  async function run(action: () => Promise<void>, savedProfile = false) {
    setBusy(true); setFeedback('');
    try { await action(); if (savedProfile) setDraft({}); setFeedback(t(savedProfile ? 'shop.saved' : 'shop.claimed')); }
    catch { setFeedback(t('shop.error')); }
    finally { setBusy(false); }
  }
  function togglePreview(item: CatalogItem) {
    const next = { ...draft };
    if (draft[item.slot] === item.id) delete next[item.slot];
    else next[item.slot] = item.id;
    changeDraft(next);
  }
  return <section className={`shop-page${mobile ? ' shop-page--mobile' : ''}`}>
    <h1 className={mobile ? 'sr-only' : undefined}>{t('shop.title')}</h1>
    <ShopHero collection={collection} user={user} ownedCount={collectionOwnedCount(collection, owned)} totalCount={collection.bundleItemKeys.length} claiming={pending}
      onClaimCollection={() => void run(() => shop.claimCollection(collection.theme))} onTryCollection={() => changeDraft({ ...draft, ...collection.items })} onEquipCollection={() => void run(() => applyShopDraft(user, collection.items), true)} />
    <nav className="shop-collections" aria-label={t('shop.collections')}>
      <button type="button" aria-pressed={collectionTheme === 'all'} onClick={() => setCollection('all')}>{t('shop.allCollections')}</button>
      {COSMETIC_CATALOG_COLLECTIONS.map(set => <button type="button" key={set.theme} data-collection={set.theme} data-premium={set.tier === 'collector' || undefined} aria-pressed={collectionTheme === set.theme} onClick={() => setCollection(set.theme)}><span aria-hidden="true" className="collectibles-chip" />{set.title}</button>)}
    </nav>
    <div className="shop-filters"><nav className="shop-actions" aria-label={t('shop.categories')}>{(['all', ...COSMETIC_SLOTS, 'sound'] as const).map(slot => <button type="button" key={slot} aria-pressed={category === slot} onClick={() => setCategory(slot)}>{t(`shop.${slot}`)}</button>)}</nav>
      <label><input type="checkbox" checked={onlyOwned} onChange={event => setOnlyOwned(event.target.checked)} /> {t('shop.onlyOwned')}</label>
      <input type="search" aria-label={t('shop.search')} placeholder={t('shop.search')} value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    <p role="status">{feedback || (shop.error ? t('shop.error') : shop.loading ? t('shop.loading') : '')}{shop.error && !shop.loading && <> <button type="button" onClick={() => void useShopStore.getState().fetchInventory(user.id)}>{t('shop.retry')}</button></>}</p>
    <div className="shop-layout">
      <div className="shop-grid" aria-label={t('shop.catalog')}>{items.map(item => <ShopProductCard key={item.key} item={item} user={user} owned={owned.has(item.key)} equipped={saved?.[item.slot] === item.id} previewing={draft[item.slot] === item.id} claiming={pending}
        onPreview={() => togglePreview(item)} onClaim={() => void run(() => shop.claimItem(item.key))} onToggleEquip={() => void run(() => applyShopDraft(user, { [item.slot]: saved?.[item.slot] === item.id ? null : item.id }), true)} />)}
        {!items.length && <p>{t('shop.empty')}</p>}
      </div>
      <ShopFittingRoom user={user} mobile={mobile} draft={draft} busy={pending} onApply={() => void run(() => applyShopDraft(user, draft), true)} onReset={() => changeDraft({})} onClear={() => changeDraft(Object.fromEntries(COSMETIC_SLOTS.map(slot => [slot, null])))} />
    </div>
  </section>;
}
