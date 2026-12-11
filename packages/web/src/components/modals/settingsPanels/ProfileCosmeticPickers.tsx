import { SpaceTagChip } from '../../ui/SpaceTagChip';
import { useSpaceStore } from '../../../stores/spaceStore';
import { isIssuedByHome } from '../../../utils/identity';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readCosmetics, type User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { useShopStore } from '../../../stores/shopStore';
import { describeError } from '../../../i18n/errors';
import { plainJoinSounds, setPlainJoinSounds } from '../../../utils/joinSoundPref';
import { buildCosmeticEquipmentPatch, formatCatalogItemDisplayTitle, resolveJoinSoundUrl } from '../../../utils/shopCatalog';

/** Saved straight away and kept apart from the fitting room, so trying sounds never touches the outfit draft. */
export function JoinSoundPicker({ user, busy, setBusy }: { user: User; busy: boolean; setBusy: (busy: boolean) => void }) {
  const { t, i18n } = useTranslation('settings');
  const save = useAuthStore(state => state.updateProfile);
  const catalogItems = useShopStore(s => s.items);
  const archivedItems = useShopStore(s => s.archivedItems);
  const claimedKeys = useShopStore(s => s.claimedKeys);
  const loadedForUserId = useShopStore(s => s.loadedForUserId);
  const ownedKeys = loadedForUserId === user.id ? claimedKeys : [];
  const [error, setError] = useState('');
  const [plain, setPlain] = useState(plainJoinSounds);
  const current = readCosmetics(user.cosmetics)?.sound ?? null;
  const sounds = [...catalogItems, ...archivedItems].filter(item => item.scope !== 'space' && item.slot === 'sound' &&
    (item.id === current || item.availability === 'free' || ownedKeys.includes(item.key)));
  const choices = [{ id: null, title: t('collectibles.joinSound.default') }, ...sounds.map(item => ({ id: item.id, title: formatCatalogItemDisplayTitle(item, t, i18n.language) }))];
  const preview = (sound: string | null) => {
    // Loaded on demand: the voice stack is heavy and needs AudioWorklet support.
    void Promise.all([import('../../../audio/AudioManager'), import('../../../utils/sfx')]).then(async ([{ AudioManager }, { getSfxVolume }]) => {
      const audio = AudioManager.getInstance();
      // AudioManager falls back to user_join.ogg if the catalog asset is unavailable.
      const volume = getSfxVolume();
      if (sound) await audio.playSound(`join_${sound}`, { volume, url: resolveJoinSoundUrl(sound) });
      else await audio.playSound('user_join', { volume });
    }).catch(() => { /* preview is optional; saving still works without audio */ });
  };
  async function pick(sound: string | null) {
    const auth = useAuthStore.getState();
    if (auth.user?.id !== user.id) return;
    preview(sound);
    if (sound === current) return;
    setBusy(true); setError('');
    // Merge with the latest saved outfit, not the props snapshot.
    try { await save({ cosmetics: buildCosmeticEquipmentPatch(auth.user.cosmetics, { sound }) }); }
    catch (err) { setError(describeError(err)); }
    finally { setBusy(false); }
  }
  return <fieldset className="join-sounds space-y-2 rounded-lg border border-white/[0.06] p-3">
    <legend className="px-1 text-sm font-semibold">{t('collectibles.joinSound.title')}</legend>
    <p className="text-xs text-txt-tertiary">{t('collectibles.joinSound.hint')}</p>
    <div className="flex flex-wrap gap-1.5">
      {choices.map(({ id: sound, title }) => <button key={sound === null ? 'default' : `sound:${sound}`} type="button" disabled={busy}
        aria-pressed={current === sound}
        onClick={() => void pick(sound)}
        className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${current === sound ? 'border-accent-primary bg-accent-primary/15 text-txt-primary' : 'border-white/10 text-txt-secondary hover:border-white/25'}`}>
        {title}
      </button>)}
    </div>
    <label className="flex items-center gap-2 text-xs text-txt-secondary cursor-pointer">
      <input type="checkbox" checked={plain} className="accent-accent-primary"
        onChange={event => { setPlain(event.target.checked); setPlainJoinSounds(event.target.checked); }} />
      {t('collectibles.joinSound.plainForOthers')}
    </label>
    {error && <p role="alert" className="text-xs text-txt-danger">{error}</p>}
  </fieldset>;
}

export function SpaceTagPicker({ user, busy, setBusy }: { user: User; busy: boolean; setBusy: (busy: boolean) => void }) {
  const { t } = useTranslation('common');
  const spaces = useSpaceStore(state => state.spaces);
  const save = useAuthStore(state => state.updateProfile);
  const [error, setError] = useState('');
  const current = readCosmetics(user.cosmetics)?.tag;
  if (!isIssuedByHome(user, '')) return null;
  const eligible = spaces.filter(space => !space._instanceOrigin && space.serverTag);
  async function pick(spaceId: string | null) {
    const auth = useAuthStore.getState();
    if (auth.user?.id !== user.id) return;
    setBusy(true); setError('');
    const rest = { ...readCosmetics(auth.user.cosmetics) };
    delete rest.games;
    try { await save({ cosmetics: { ...rest, tag: spaceId ? { spaceId } : null } }); }
    catch (err) { setError(describeError(err)); }
    finally { setBusy(false); }
  }
  return <fieldset className="space-y-2 rounded-lg border border-white/[0.06] p-3">
    <legend className="px-1 text-sm font-semibold">{t('spaceTag.title')}</legend>
    {eligible.map(space => <button key={space.id} type="button" disabled={busy || current?.spaceId === space.id} onClick={() => void pick(space.id)} className="flex items-center gap-2 text-sm w-full text-left"><SpaceTagChip tag={space.serverTag} /><span className="truncate">{space.name}</span><span className="ml-auto">{current?.spaceId === space.id ? '✓' : t('spaceTag.wear')}</span></button>)}
    {!eligible.length && <p className="text-xs text-txt-tertiary">{t('spaceTag.empty')}</p>}
    {current && <button type="button" disabled={busy} onClick={() => void pick(null)}>{t('spaceTag.clear')}</button>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
