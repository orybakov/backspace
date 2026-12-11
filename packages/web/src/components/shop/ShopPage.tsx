import { useEffect, useState, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { equippedItemKeys, type CatalogCollectionEntry, type CatalogItem, type User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { COSMETIC_SLOTS, collectionOwnedCount, filterCatalogItems, readCosmetics, resolveCollectionPalette, formatCatalogItemDisplayTitle, type ShopCategoryFilter } from '../../utils/shopCatalog';
import { ShopHero, collectionDisplayTitle } from './ShopHero';
import { ShopProductCard } from './ShopProductCard';
import { applyShopDraft, ShopFittingRoom, type ShopDraft } from './ShopFittingRoom';
import { ShopWardrobe } from './ShopWardrobe';
import '../../styles/shop.css';

type ShopTab = 'collections' | 'all' | 'wardrobe';
const tabs: ShopTab[] = ['collections', 'all', 'wardrobe'];
export function ShopPage({ mobile = false, initialTab = 'collections' }: { mobile?: boolean; initialTab?: ShopTab }) {
  const user = useAuthStore(state => state.user);
  return user ? <ShopContent key={user.id} user={user} mobile={mobile} initialTab={initialTab} /> : null;
}

function ShopContent({ user, mobile, initialTab }: { user: User; mobile: boolean; initialTab: ShopTab }) {
  const { t, i18n } = useTranslation('settings');
  const lang = i18n.resolvedLanguage ?? i18n.language;
  const shop = useShopStore();
  const [tab, setTab] = useState(initialTab);
  const [fittingOpen, setFittingOpen] = useState(!mobile);
  const [collectionTheme, setCollection] = useState('all');
  const [category, setCategory] = useState<ShopCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [draft, setDraft] = useState<ShopDraft>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const tabId = useId();
  useEffect(() => {
    if (useShopStore.getState().error) useShopStore.getState().invalidate();
    void useShopStore.getState().fetchCatalog();
  }, [user.id]);
  useEffect(() => {
    if (!shop.loading && !shop.error && shop.loadedForUserId !== user.id) void useShopStore.getState().fetchInventory(user.id);
  }, [user.id, shop.loadedForUserId, shop.loading, shop.error]);
  const owned = new Set([...(shop.loadedForUserId === user.id ? shop.claimedKeys : []), ...equippedItemKeys(user.cosmetics)]);
  const ownedCount = new Set([...shop.items, ...shop.archivedItems].filter(item => item.scope !== 'space' && owned.has(item.key)).map(item => item.key)).size;
  const collections = shop.collections.filter(set => set.scope !== 'space' && set.availability !== 'archived');
  const activeItems = shop.items.filter(item => item.scope !== 'space' && item.availability !== 'archived');
  const activeTheme = collections.some(set => set.theme === collectionTheme) ? collectionTheme : 'all';
  const collection = collections.find(set => activeItems.some(item => item.collectionTheme === set.theme && item.slot !== 'sound')) ?? collections[0];
  const search = query.trim().toLowerCase();
  const items = filterCatalogItems({ items: activeItems, category: tab === 'all' ? category : 'all', collectionTheme: tab === 'all' ? activeTheme : 'all', query: '', ownedSet: owned, onlyOwned: tab === 'all' && onlyOwned })
    .filter(item => !search || [item.id, formatCatalogItemDisplayTitle(item, t, lang), item.title, item.collectionTitle, item.collectionTheme, item.slot, ...(item.collectionTheme ? collections.filter(set => set.theme === item.collectionTheme).map(set => collectionDisplayTitle(set, lang)) : [])].some(value => value?.toLowerCase().includes(search)));
  const saved = readCosmetics(user.cosmetics);
  const pending = busy || shop.loading || shop.catalogLoading || shop.claimingKey !== null;
  const mutationBlocked = pending || !shop.catalogLoaded || shop.loadedForUserId !== user.id || !!shop.catalogError || !!shop.error;
  const isSetClaimable = (set: CatalogCollectionEntry) => set.availability === 'free' && set.bundleItemKeys.length > 0 && set.bundleItemKeys.every(key => activeItems.some(item => item.key === key && item.availability === 'free'));
  const setDraftFor = (set: CatalogCollectionEntry): ShopDraft => Object.fromEntries(activeItems.filter(item => set.bundleItemKeys.includes(item.key)).map(item => [item.slot, item.id]));
  const changeDraft = (value: ShopDraft) => { setDraft(value); setFeedback(''); };
  async function run(action: () => Promise<void>, { savedProfile = false, clearDraftSlots }: { savedProfile?: boolean; clearDraftSlots?: 'all' | (keyof ShopDraft)[] } = {}) {
    setBusy(true); setFeedback('');
    try {
      await action();
      if (clearDraftSlots === 'all') setDraft({});
      else if (clearDraftSlots) setDraft(previous => {
        const next = { ...previous };
        for (const slot of clearDraftSlots) delete next[slot];
        return next;
      });
      setFeedback(t(savedProfile ? 'shop.saved' : 'shop.claimed'));
    }
    catch { setFeedback(t('shop.error')); }
    finally { setBusy(false); }
  }
  function togglePreview(item: CatalogItem) {
    const next = { ...draft };
    if (draft[item.slot] === item.id) delete next[item.slot];
    else next[item.slot] = item.id;
    changeDraft(next); setFittingOpen(true);
  }
  function trySet(set: CatalogCollectionEntry) { changeDraft({ ...draft, ...setDraftFor(set) }); setFittingOpen(true); }
  function claimSet(set: CatalogCollectionEntry) { if (!mutationBlocked && isSetClaimable(set)) void run(() => shop.claimCollection(set.theme)); }
  function equipSet(set: CatalogCollectionEntry) {
    if (mutationBlocked) return;
    const setDraft = setDraftFor(set);
    void run(() => applyShopDraft(user, setDraft), { savedProfile: true, clearDraftSlots: Object.keys(setDraft) as (keyof ShopDraft)[] });
  }
  const cards = (rows: CatalogItem[]) => rows.map(item => <ShopProductCard key={item.key} item={item} user={user} owned={owned.has(item.key)} equipped={saved?.[item.slot] === item.id} previewing={draft[item.slot] === item.id} claiming={pending} mutationBlocked={mutationBlocked}
    onPreview={() => togglePreview(item)} onClaim={() => void run(() => shop.claimItem(item.key))} onToggleEquip={() => void run(() => applyShopDraft(user, { [item.slot]: saved?.[item.slot] === item.id ? null : item.id }), { savedProfile: true, clearDraftSlots: [item.slot] })} />);
  const sounds = items.filter(item => item.slot === 'sound');
  const loose = items.filter(item => item.slot !== 'sound' && !collections.some(set => set.theme === item.collectionTheme));
  return <section className={`shop-page${mobile ? ' shop-page--mobile' : ''}`}>
    <header className="shop-topbar">
      <h1 className={mobile ? 'sr-only' : undefined}>{t('shop.title')}</h1>
      <div className="shop-tabs" role="tablist" aria-label={t('shop.title')}>{tabs.map((value, index) => <button type="button" role="tab" key={value} id={`${tabId}-${value}`} aria-controls={`${tabId}-panel`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length] : event.key === 'ArrowLeft' ? tabs[(index + tabs.length - 1) % tabs.length] : event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[tabs.length - 1] : undefined;
        if (next) { event.preventDefault(); setTab(next); document.getElementById(`${tabId}-${next}`)?.focus(); }
      }}>{t(value === 'collections' ? 'shop.collectionsTab' : value === 'all' ? 'shop.allItemsTab' : 'shop.wardrobeTab', { count: ownedCount })}</button>)}</div>
      {tab !== 'wardrobe' && <div className="shop-topbar-tools"><input type="search" aria-label={t('shop.search')} placeholder={t('shop.search')} value={query} onChange={event => setQuery(event.target.value)} /><button type="button" aria-pressed={fittingOpen} aria-expanded={fittingOpen} onClick={() => setFittingOpen(!fittingOpen)}>{t('shop.fitting')}</button></div>}
    </header>
    <p role="status">{feedback || (shop.error || shop.catalogError ? t('shop.error') : shop.loading || shop.catalogLoading ? t('shop.loading') : '')}{((shop.error && !shop.loading) || (shop.catalogError && !shop.catalogLoading)) && <> <button type="button" onClick={() => {
      if (shop.error) void shop.fetchInventory(user.id);
      if (shop.catalogError) void shop.fetchCatalog(true);
    }}>{t('shop.retry')}</button></>}</p>
    <div role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-${tab}`}>
      {tab === 'wardrobe' ? <ShopWardrobe mode="full" user={user} busy={busy} setBusy={setBusy} onBrowseSlot={slot => { setCategory(slot); setCollection('all'); setQuery(''); setOnlyOwned(false); setTab('all'); }} /> : <div className={`shop-layout${fittingOpen ? ' shop-layout--fitting' : ''}`}>
        <main className="shop-storefront" aria-label={t('shop.catalog')}>
          {tab === 'collections' ? <>
            {collection && <ShopHero collection={collection} user={user} ownedCount={collectionOwnedCount(collection, owned)} totalCount={collection.bundleItemKeys.length} claiming={mutationBlocked} claimableCollection={isSetClaimable(collection)} onClaimCollection={() => claimSet(collection)} onTryCollection={() => trySet(collection)} onEquipCollection={() => equipSet(collection)} />}
            {collections.map(set => {
              const rows = items.filter(item => item.collectionTheme === set.theme && item.slot !== 'sound');
              if (!rows.length) return null;
              const collectedCount = collectionOwnedCount(set, owned);
              const complete = set.bundleItemKeys.length > 0 && collectedCount === set.bundleItemKeys.length;
              return <section className="shop-shelf" key={set.theme} aria-label={collectionDisplayTitle(set, lang)}>
                <header className="shop-shelf-header"><span className="shop-shelf-dot" style={{ background: resolveCollectionPalette(set.theme)?.accent }} /><h2>{collectionDisplayTitle(set, lang)}</h2><small>{t('shop.progress', { owned: collectedCount, total: set.bundleItemKeys.length })}</small><div className="shop-actions"><button type="button" disabled={pending} onClick={() => trySet(set)}>{t('shop.trySet')}</button><button type="button" disabled={mutationBlocked || (!complete && !isSetClaimable(set))} onClick={() => complete ? equipSet(set) : claimSet(set)}>{t(complete ? 'shop.equipSet' : 'shop.claimSet')}</button></div></header>
                <div className="shop-grid">{cards(rows)}</div>
              </section>;
            })}
            {loose.length > 0 && <section className="shop-shelf"><h2>{t('shop.allItemsTab')}</h2><div className="shop-grid">{cards(loose)}</div></section>}
            {sounds.length > 0 && <section className="shop-shelf" aria-label={t('shop.sound')}><h2>{t('shop.sound')}</h2><div className="shop-grid">{cards(sounds)}</div></section>}
          </> : <><div className="shop-filters"><nav className="shop-actions" aria-label={t('shop.categories')}>{(['all', ...COSMETIC_SLOTS, 'sound'] as const).map(slot => <button type="button" key={slot} aria-pressed={category === slot} onClick={() => setCategory(slot)}>{t(`shop.${slot}`)}</button>)}</nav>
            <select aria-label={t('shop.collections')} value={activeTheme} onChange={event => setCollection(event.target.value)}><option value="all">{t('shop.allCollections')}</option>{collections.map(set => <option key={set.theme} value={set.theme}>{collectionDisplayTitle(set, lang)}</option>)}</select>
            <label><input type="checkbox" checked={onlyOwned} onChange={event => setOnlyOwned(event.target.checked)} /> {t('shop.onlyOwned')}</label>
          </div><div className="shop-grid" aria-label={t('shop.catalog')}>{cards(items)}</div></>}
          {!items.length && <p>{t('shop.empty')}</p>}
        </main>
        {fittingOpen && <ShopFittingRoom user={user} draft={draft} busy={mutationBlocked} onApply={() => void run(() => applyShopDraft(user, draft), { savedProfile: true, clearDraftSlots: 'all' })} onReset={() => changeDraft({})} onClear={() => changeDraft(Object.fromEntries([...COSMETIC_SLOTS, 'sound'].map(slot => [slot, null])))} onClose={() => setFittingOpen(false)} />}
      </div>}
    </div>
  </section>;
}
