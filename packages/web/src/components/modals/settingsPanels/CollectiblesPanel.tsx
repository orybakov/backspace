import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COSMETIC_SLOTS, NEON_REVENANT, encodeCosmetics, readCosmetics, type CosmeticSlot, type Cosmetics, type User } from '@backspace/shared';
import { useAuthStore } from '../../../stores/authStore';
import { describeError } from '../../../i18n/errors';
import { profilePresentation } from '../../../utils/profilePresentation';
import { Avatar } from '../../ui/Avatar';

const titles = { avatar: 'Spectral Crown', effect: 'Neon Storm', frame: 'Revenant Chassis', plate: 'Ghostline', name: 'Chromatic' };
const collectionTitle = 'NEON REVENANT';

export function CollectiblesPanel({ user }: { user: User }) {
  const { t } = useTranslation('settings');
  const save = useAuthStore(state => state.updateProfile);
  // Only override slots touched in the fitting room. Other tabs can change the rest.
  const [choices, setChoices] = useState<Partial<Record<CosmeticSlot, boolean>>>({});
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const saved = readCosmetics(user.cosmetics);
  const equipped: Cosmetics = Object.fromEntries(COSMETIC_SLOTS.filter(slot => choices[slot] ?? !!saved?.[slot]).map(slot => [slot, NEON_REVENANT[slot]]));
  const dirty = encodeCosmetics(equipped) !== encodeCosmetics(user.cosmetics ?? null);
  const preview = { ...user, cosmetics: equipped };
  const name = user.displayName || user.username;
  const presentation = profilePresentation(preview);
  const slots = COSMETIC_SLOTS.filter(slot => `${titles[slot]} ${t(`collectibles.${slot}`)} NEON REVENANT`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function choose(value: Cosmetics | undefined) {
    setFeedback('');
    setChoices(value ? Object.fromEntries(COSMETIC_SLOTS.map(slot => [slot, !!value[slot]])) : {});
  }
  function toggle(slot: CosmeticSlot) {
    setFeedback('');
    setChoices(current => ({ ...current, [slot]: !equipped[slot] }));
  }
  async function apply() {
    setBusy(true); setFeedback('');
    try { await save({ cosmetics: readCosmetics(equipped) }); setChoices({}); setFeedback(t('collectibles.saved')); }
    catch (error) { setFeedback(describeError(error)); }
    finally { setBusy(false); }
  }
  return <section className="collectibles space-y-4">
    <h2 className="text-lg font-semibold">{t('collectibles.title')}</h2>
    <header className="collectibles-hero"><small>{t('collectibles.free')}</small><h3>{collectionTitle}</h3>
      <button type="button" disabled={busy} onClick={() => choose(NEON_REVENANT)}>{t('collectibles.trySet')}</button></header>
    <input type="search" className="w-full rounded-md bg-surface-input px-3 py-2" aria-label={t('collectibles.search')} placeholder={t('collectibles.search')} value={query} onChange={e => setQuery(e.target.value)} />
    <div className="collectibles-grid">{slots.map(slot => <button key={slot} type="button" disabled={busy} aria-pressed={!!equipped[slot]} onClick={() => toggle(slot)}>
      <span aria-hidden="true" className={`collectibles-poster poster-${slot}`}>{slot === 'name' ? 'Aa' : ''}</span>
      <small>{t(`collectibles.${slot}`)} {equipped[slot] && '✓'}</small><strong>{titles[slot]}</strong>
    </button>)}</div>{!slots.length && <p>{t('collectibles.empty')}</p>}
    <h3 className="text-sm font-semibold">{t('profileStudio.preview')}</h3>
    <div className={`relative rounded-xl overflow-hidden ${presentation.className}`} style={presentation.style}>
      <div className="neon-banner h-20 bg-surface-input" style={user.banner ? { backgroundImage: `url(${JSON.stringify(/^(?:https?:|\/)/.test(user.banner) ? user.banner : `/api/uploads/${user.banner}`)})`, backgroundPosition: 'center', backgroundSize: 'cover' } : { background: presentation.banner ?? undefined }} />
      <div className="relative px-5 pb-4"><Avatar user={preview} src={user.avatar} name={name} size={64} status={user.status} profileFrame={presentation.frame} className="-mt-6" />
        <div className="profile-name font-bold">{name}</div><small>@{user.username}</small></div>
    </div>
    <div className="flex items-center gap-3 rounded-lg px-3 py-2" data-plate={equipped.plate}>
      <Avatar user={preview} src={user.avatar} name={name} size={32} status={user.status} /><span data-cosmetic-name={equipped.name} className="truncate">{name}</span></div>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy || !dirty} onClick={apply}>{t('collectibles.apply')}</button>
      <button type="button" disabled={busy || !dirty} onClick={() => choose(undefined)}>{t('collectibles.cancel')}</button>
      <button type="button" disabled={busy || !Object.keys(equipped).length} onClick={() => choose({})}>{t('collectibles.clear')}</button>
    </div><p role="status" className="text-sm">{feedback}</p>
  </section>;
}
