import { SpaceTagChip } from '../../ui/SpaceTagChip';
import { useSpaceStore } from '../../../stores/spaceStore';
import { isIssuedByHome } from '../../../utils/identity';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COSMETIC_COLLECTIONS, COSMETIC_SLOTS, JOIN_SOUNDS, encodeCosmetics, readCosmetics, type JoinSound, type CosmeticSlot, type Cosmetics, type User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { describeError } from '../../../i18n/errors';
import { profilePresentation } from '../../../utils/profilePresentation';
import { plainJoinSounds, setPlainJoinSounds } from '../../../utils/joinSoundPref';
import { Avatar } from '../../ui/Avatar';

function itemTitle(id: string) {
  return id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}
type Choices = { [K in CosmeticSlot]?: Cosmetics[K] | null };

/** Type sample on name-colour posters; decorative and hidden from assistive tech. */
const NAME_SAMPLE = 'Aa';

export function CollectiblesPanel({ user }: { user: User }) {
  const { t } = useTranslation('settings');
  const save = useAuthStore(state => state.updateProfile);
  // Only override slots touched in the fitting room. Other tabs can change the rest.
  const [choices, setChoices] = useState<Choices>({});
  const [collection, setCollection] = useState<typeof COSMETIC_COLLECTIONS[number]>(COSMETIC_COLLECTIONS[0]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const saved = readCosmetics(user.cosmetics);
  const equipped = readCosmetics({ ...saved, ...choices }) ?? {};
  const clearRequested = COSMETIC_SLOTS.every(slot => choices[slot] === null);
  // The join sound is saved by its own picker; the outfit controls cover the visual slots only.
  const hasSavedItems = COSMETIC_SLOTS.some(slot => saved?.[slot]);
  const dirty = (clearRequested && hasSavedItems) || encodeCosmetics(equipped) !== encodeCosmetics(user.cosmetics ?? null);
  const preview = { ...user, cosmetics: equipped };
  const name = user.displayName || user.username;
  const presentation = profilePresentation(preview);
  const term = query.trim().toLocaleLowerCase();
  const items = (term ? COSMETIC_COLLECTIONS : [collection]).flatMap(({ theme, title, items }) => COSMETIC_SLOTS
    .map(slot => ({ slot, id: items[slot], theme, title }))
    .filter(({ slot, id }) => `${itemTitle(id)} ${t(`collectibles.${slot}`)} ${title}`.toLocaleLowerCase().includes(term)));
  function choose(value: Cosmetics | undefined) {
    setFeedback('');
    setChoices(value ? Object.fromEntries(COSMETIC_SLOTS.map(slot => [slot, value[slot] ?? null])) : {});
  }
  function toggle<K extends CosmeticSlot>(slot: K, id: NonNullable<Cosmetics[K]>) {
    setFeedback('');
    setChoices(current => ({ ...current, [slot]: equipped[slot] === id ? null : id }));
  }
  async function apply() {
    setBusy(true); setFeedback('');
    try { const outfit = { ...equipped }; delete outfit.tag; delete outfit.games; await save({ cosmetics: readCosmetics(outfit) }); setChoices({}); setFeedback(t('collectibles.saved')); }
    catch (error) { setFeedback(describeError(error)); }
    finally { setBusy(false); }
  }
  const bannerStyle = user.banner
    ? { backgroundImage: `url(${JSON.stringify(/^(?:https?:|\/)/.test(user.banner) ? user.banner : `/api/uploads/${user.banner}`)})`, backgroundPosition: 'center', backgroundSize: 'cover' }
    : { background: presentation.banner ?? undefined };
  return <section className="collectibles space-y-4">
    <h2 className="text-lg font-semibold">{t('collectibles.title')}</h2>
    <div className="collectibles-sets">{COSMETIC_COLLECTIONS.map(set => <button type="button" key={set.theme} data-collection={set.theme} data-premium={'premium' in set || undefined} aria-pressed={collection === set} onClick={() => { setCollection(set); setQuery(''); }}>
      <span aria-hidden="true" className="collectibles-chip" />{set.title}</button>)}</div>
    <div className="collectibles-layout">
      <div className="space-y-4 min-w-0">
        <header className="collectibles-hero" data-collection={collection.theme} data-premium={'premium' in collection || undefined}><small>{'premium' in collection ? `${t('collectibles.premium')} · ${t('collectibles.free')}` : t('collectibles.free')}</small><h3>{collection.title}</h3>
          <button type="button" disabled={busy} onClick={() => choose(collection.items)}>{t('collectibles.trySet')}</button></header>
        <input type="search" className="w-full rounded-md bg-surface-input px-3 py-2" aria-label={t('collectibles.search')} placeholder={t('collectibles.search')} value={query} onChange={e => setQuery(e.target.value)} />
        <div className="collectibles-grid">{items.map(({ slot, id, theme, title }) => <button key={id} type="button" data-collection={theme} disabled={busy} aria-pressed={equipped[slot] === id} onClick={() => toggle(slot, id)}>
          <span aria-hidden="true" className={`collectibles-poster poster-${slot}`}>{slot === 'name' ? NAME_SAMPLE : ''}</span>
          <small>{term && `${title} · `}{t(`collectibles.${slot}`)} {equipped[slot] === id && '✓'}</small><strong>{itemTitle(id)}</strong>
        </button>)}</div>{!items.length && <p>{t('collectibles.empty')}</p>}
      </div>
      <aside className="collectibles-fitting" aria-label={t('collectibles.preview')}>
        <h3 className="text-sm font-semibold">{t('collectibles.preview')}</h3>
        <div className={`collectibles-card glass-modal relative rounded-[12px] overflow-hidden ${presentation.className}`} style={presentation.style}>
          <span aria-hidden="true" className="cosmetic-fx"><i /></span>
          <div className="neon-banner h-[80px]" style={bannerStyle} />
          <div className="relative px-4 pb-4">
            <Avatar user={preview} src={user.avatar} name={name} size={80} status={user.status} profileFrame={presentation.frame} ring={{ width: 4, color: 'rgba(20,20,26,0.85)' }} className="mt-[-44px] mb-3" />
            <div className="profile-name text-[16px] font-semibold leading-tight">{name} <SpaceTagChip tag={equipped.tag} /></div>
            <div className="text-[13px] text-txt-tertiary">@{user.username}</div>
            <div className="border-t border-white/[0.06] my-3" />
            <p className="text-[13px] text-txt-secondary whitespace-pre-wrap break-words">{user.bio || t('collectibles.previewBio')}</p>
            <div className="border-t border-white/[0.06] my-3" />
            <div aria-hidden="true" className="collectibles-fake-button">{t('collectibles.sendMessage')}</div>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg px-3 py-2" data-plate={equipped.plate}>
          <Avatar user={preview} src={user.avatar} name={name} size={32} status={user.status} /><span data-cosmetic-name={equipped.name} className="truncate">{name}</span></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || !dirty} onClick={apply}>{t('collectibles.apply')}</button>
          <button type="button" disabled={busy || !dirty} onClick={() => choose(undefined)}>{t('collectibles.cancel')}</button>
          <button type="button" disabled={busy || clearRequested || (!COSMETIC_SLOTS.some(slot => equipped[slot]) && !hasSavedItems)} onClick={() => choose({})}>{t('collectibles.clear')}</button>
        </div>
        <p role="status" className="text-sm">{feedback}</p>
        <SpaceTagPicker user={user} busy={busy} setBusy={setBusy} />
        <JoinSoundPicker user={user} busy={busy} setBusy={setBusy} />
      </aside>
    </div>
  </section>;
}

/** Saved straight away and kept apart from the fitting room, so trying sounds never touches the outfit draft. */
function JoinSoundPicker({ user, busy, setBusy }: { user: User; busy: boolean; setBusy: (busy: boolean) => void }) {
  const { t } = useTranslation('settings');
  const save = useAuthStore(state => state.updateProfile);
  const [error, setError] = useState('');
  const [plain, setPlain] = useState(plainJoinSounds);
  const current = readCosmetics(user.cosmetics)?.sound ?? null;
  const preview = (sound: JoinSound | null) => {
    // Loaded on demand: the voice stack is heavy and needs AudioWorklet support.
    void Promise.all([import('../../../audio/AudioManager'), import('../../../utils/sfx')]).then(([{ AudioManager }, { getSfxVolume }]) =>
      AudioManager.getInstance().playSound(sound ? `join_${sound}` : 'user_join', { volume: getSfxVolume() }))
      .catch(() => { /* preview is optional; saving still works without audio */ });
  };
  async function pick(sound: JoinSound | null) {
    preview(sound);
    if (sound === current) return;
    setBusy(true); setError('');
    // Merge with the latest saved outfit, not the props snapshot.
    const rest = { ...readCosmetics(useAuthStore.getState().user?.cosmetics ?? user.cosmetics) };
    delete rest.sound;
    delete rest.tag;
    delete rest.games;
    try { await save({ cosmetics: readCosmetics(sound ? { ...rest, sound } : rest) }); }
    catch (err) { setError(describeError(err)); }
    finally { setBusy(false); }
  }
  return <fieldset className="join-sounds space-y-2 rounded-lg border border-white/[0.06] p-3">
    <legend className="px-1 text-sm font-semibold">{t('collectibles.joinSound.title')}</legend>
    <p className="text-xs text-txt-tertiary">{t('collectibles.joinSound.hint')}</p>
    <div className="flex flex-wrap gap-1.5">
      {([null, ...JOIN_SOUNDS] as (JoinSound | null)[]).map(sound => <button key={sound ?? 'default'} type="button" disabled={busy}
        aria-pressed={current === sound}
        onClick={() => void pick(sound)}
        className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${current === sound ? 'border-accent-primary bg-accent-primary/15 text-txt-primary' : 'border-white/10 text-txt-secondary hover:border-white/25'}`}>
        {t(`collectibles.joinSound.${sound ?? 'default'}`)}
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

function SpaceTagPicker({ user, busy, setBusy }: { user: User; busy: boolean; setBusy: (busy: boolean) => void }) {
  const { t } = useTranslation('common');
  const spaces = useSpaceStore(state => state.spaces);
  const save = useAuthStore(state => state.updateProfile);
  const [error, setError] = useState('');
  const current = readCosmetics(user.cosmetics)?.tag;
  if (!isIssuedByHome(user, '')) return null;
  const eligible = spaces.filter(space => !space._instanceOrigin && space.serverTag);
  async function pick(spaceId: string | null) {
    setBusy(true); setError('');
    const rest = { ...readCosmetics(useAuthStore.getState().user?.cosmetics ?? user.cosmetics) };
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
