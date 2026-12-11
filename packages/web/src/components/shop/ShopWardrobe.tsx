import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COSMETIC_SLOTS, equippedItemKeys, readCosmetics, toCosmeticItemKey, type CatalogItem, type CatalogSlot, type User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useShopStore } from '../../stores/shopStore';
import { describeError } from '../../i18n/errors';
import { plainJoinSounds, setPlainJoinSounds } from '../../utils/joinSoundPref';
import { buildCosmeticEquipmentPatch, formatCatalogItemDisplayTitle, resolveJoinSoundUrl, resolveCollectionPalette } from '../../utils/shopCatalog';
import { CosmeticEmptyThumb, CosmeticPreviewThumb } from './CosmeticPreviewThumb';
import { ShopProfilePreview, type ShopDraft } from './ShopFittingRoom';
import { collectionDisplayTitle } from './ShopHero';
import '../../styles/shop.css';

interface Props {
  user: User;
  mode: 'full' | 'compact';
  onBrowseSlot?: (slot: CatalogSlot) => void;
  busy?: boolean;
  setBusy?: (busy: boolean) => void;
}

function previewSound(sound: string | null) {
  // Keep the voice stack lazy, just as in the settings sound picker.
  void Promise.all([import('../../audio/AudioManager'), import('../../utils/sfx')]).then(async ([{ AudioManager }, { getSfxVolume }]) => {
    const audio = AudioManager.getInstance();
    const volume = getSfxVolume();
    if (sound) await audio.playSound(`join_${sound}`, { volume, url: resolveJoinSoundUrl(sound) });
    else await audio.playSound('user_join', { volume });
  }).catch(() => { /* Optional preview; playback failure must not block equipping. */ });
}

/** The full wardrobe lives in the shop; settings reuse just its visual equipment controls. */
export function ShopWardrobe({ user, mode = 'full', onBrowseSlot, busy: controlledBusy, setBusy: onBusyChange }: Props) {
  const { t, i18n } = useTranslation('settings');
  const lang = i18n.resolvedLanguage ?? i18n.language;
  const compact = mode === 'compact';
  const [selected, setSelected] = useState<CatalogSlot | null>(compact ? null : 'avatar');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [plain, setPlain] = useState(plainJoinSounds);
  const catalog = useShopStore(s => s.items);
  const archived = useShopStore(s => s.archivedItems);
  const collections = useShopStore(s => s.collections);
  const archivedCollections = useShopStore(s => s.archivedCollections);
  const claimed = useShopStore(s => s.claimedKeys);
  const loadedForUserId = useShopStore(s => s.loadedForUserId);
  const loading = useShopStore(s => s.loading);
  const catalogLoading = useShopStore(s => s.catalogLoading);
  const error = useShopStore(s => s.error);
  const catalogError = useShopStore(s => s.catalogError);
  const claiming = useShopStore(s => s.claimingKey);
  const pending = busy || !!controlledBusy || claiming !== null || loading || catalogLoading;
  const mutationBlocked = pending || loadedForUserId !== user.id || !!error || !!catalogError;
  const equipment = readCosmetics(user.cosmetics);
  const slots: CatalogSlot[] = compact ? COSMETIC_SLOTS : [...COSMETIC_SLOTS, 'sound'];
  const owned = new Set([...(loadedForUserId === user.id ? claimed : []), ...equippedItemKeys(equipment)]);
  const byKey = new Map([...archived, ...catalog].filter(item => item.scope !== 'space').map(item => [item.key, item]));

  const sets = new Map<string, typeof collections[number]>();
  for (const collection of [...archivedCollections, ...collections].filter(entry => entry.scope !== 'space')) {
    const previous = sets.get(collection.theme);
    sets.set(collection.theme, { ...collection, bundleItemKeys: [...new Set([...(previous?.bundleItemKeys ?? []), ...collection.bundleItemKeys])] });
  }
  const items = [...byKey.values()].filter(item => slots.includes(item.slot) && (owned.has(item.key) || (item.slot === 'sound' && item.availability === 'free')));
  const visible = items.filter(item => !selected || item.slot === selected);
  const currentItem = (slot: CatalogSlot) => {
    const id = equipment?.[slot];
    return id ? byKey.get(toCosmeticItemKey(slot, id)) : undefined;
  };
  const title = (item: CatalogItem) => formatCatalogItemDisplayTitle(item, t, lang);

  async function save(makePatch: (latest: User) => ShopDraft) {
    const auth = useAuthStore.getState();
    if (auth.user?.id !== user.id || mutationBlocked) return;
    setBusy(true); onBusyChange?.(true); setFeedback('');
    try { await auth.updateProfile({ cosmetics: buildCosmeticEquipmentPatch(auth.user.cosmetics, makePatch(auth.user)) }); }
    catch (err) {
      const latest = useAuthStore.getState();
      if (latest.user?.id === user.id && latest.token === auth.token) setFeedback(describeError(err));
    } finally { setBusy(false); onBusyChange?.(false); }
  }
  function toggle(item: CatalogItem) {
    if (useAuthStore.getState().user?.id !== user.id) return;
    if (item.slot === 'sound') {
      previewSound(item.id);
      if (equipment?.sound === item.id) return;
      void save(() => ({ sound: item.id }));
    } else void save(latest => ({ [item.slot]: readCosmetics(latest.cosmetics)?.[item.slot] === item.id ? null : item.id }));
  }
  function reset(slot: CatalogSlot) {
    if (useAuthStore.getState().user?.id !== user.id) return;
    if (slot === 'sound') previewSound(null);
    if (readCosmetics(useAuthStore.getState().user?.cosmetics)?.[slot]) void save(() => ({ [slot]: null }));
  }

  return <div className={`shop-wardrobe shop-wardrobe--${mode}`}>
    <div className="shop-wardrobe-main">
      {!compact && <section>
        <h2>{t('shop.collectedSets')}</h2>
        <div className="shop-wardrobe-sets">
          {[...sets.values()].map(collection => {
            const collected = collection.bundleItemKeys.filter(key => owned.has(key) && byKey.has(key));
            if (!collected.length) return null;
            const members = collected.map(key => byKey.get(key)!);
            const chosen = new Map<CatalogSlot, string>();
            for (const item of members) if (!chosen.has(item.slot) || equipment?.[item.slot] === item.id) chosen.set(item.slot, item.id);
            const equipped = [...chosen].every(([slot, id]) => equipment?.[slot] === id);
            const palette = resolveCollectionPalette(collection.theme);
            return <button type="button" key={collection.theme} className="shop-wardrobe-set" disabled={mutationBlocked} aria-pressed={equipped} onClick={() => void save(() => Object.fromEntries(chosen))}>
              <span className="shop-set-title"><strong>{collectionDisplayTitle(collection, lang)}</strong><span className="shop-badge">{t('shop.progress', { owned: collected.length, total: collection.bundleItemKeys.length })}</span></span>
              <span className="shop-set-palette" aria-hidden="true">{[palette?.accent, collection.palette?.gradientFrom, collection.palette?.gradientTo].map((color, i) => <i key={i} style={{ background: color ?? palette?.gradient }} />)}</span>
              <span className="shop-set-progress" aria-hidden="true"><i style={{ width: `${100 * collected.length / collection.bundleItemKeys.length}%`, background: palette?.accent }} /></span>
              <span>{t(equipped ? 'shop.equipped' : 'shop.equipCollected')}</span>
            </button>;
          })}
        </div>
      </section>}
      <section>
        <h2>{t('shop.activeSlots')}</h2>
        <div className="shop-wardrobe-slots" aria-label={t('shop.activeSlots')}>
          {slots.map(slot => {
            const item = currentItem(slot);
            return <button type="button" key={slot} className="shop-wardrobe-slot" aria-label={t(`shop.${slot}`)} aria-pressed={selected === slot} onClick={() => setSelected(compact && selected === slot ? null : slot)}>
              {item ? <CosmeticPreviewThumb item={item} user={user} size="sm" /> : <CosmeticEmptyThumb size="sm" />}
              <span className="shop-slot-copy"><span>{t(`shop.${slot}`)}</span><small>{item ? title(item) : t(slot === 'sound' ? 'shop.standard' : 'shop.none')}</small></span>
            </button>;
          })}
        </div>
      </section>
      <section>
        {!compact && selected && <h2>{t(`shop.${selected}`)}</h2>}
        <div className="shop-wardrobe-items">
          {!compact && selected && <button className="shop-wardrobe-tile" type="button" disabled={mutationBlocked} aria-pressed={!equipment?.[selected]} onClick={() => reset(selected)}>
            <CosmeticEmptyThumb size="md" />
            <strong>{t(selected === 'sound' ? 'shop.standard' : 'shop.unequip')}</strong>
          </button>}
          {visible.map(item => {
            const equipped = equipment?.[item.slot] === item.id;
            const label = title(item);
            return <button key={item.key} className="shop-wardrobe-tile" type="button" disabled={mutationBlocked} aria-label={label} aria-pressed={equipped} onClick={() => toggle(item)}>
              <CosmeticPreviewThumb item={item} user={user} size={compact ? 'sm' : 'md'} />
              {compact && <small>{t(`shop.${item.slot}`)}</small>}
              <strong>{label}</strong>
              {equipped && <span className="shop-badge shop-badge--equipped">{t('shop.equipped')}</span>}
            </button>;
          })}
          {!compact && selected && onBrowseSlot && <button type="button" className="shop-wardrobe-browse" onClick={() => onBrowseSlot(selected)}>{t('shop.browseMore')}</button>}
        </div>
        {!visible.length && !loading && !catalogLoading && !error && !catalogError && <p className="text-xs text-txt-secondary">{t(items.length ? 'shop.empty' : 'inventory.empty')}</p>}
        {!compact && selected === 'sound' && <label className="flex items-center gap-2 text-sm text-txt-secondary">
          <input type="checkbox" checked={plain} onChange={event => { setPlain(event.target.checked); setPlainJoinSounds(event.target.checked); }} />
          {t('collectibles.joinSound.plainForOthers')}
        </label>}
        {feedback && <p role="alert" className="text-xs text-txt-danger">{feedback}</p>}
      </section>
    </div>
    {!compact && <aside className="shop-wardrobe-live" aria-label={t('shop.livePreview')}><h2>{t('shop.livePreview')}</h2><ShopProfilePreview user={user} showChat /></aside>}
  </div>;
}
