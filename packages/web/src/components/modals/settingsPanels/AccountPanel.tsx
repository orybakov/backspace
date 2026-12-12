import { catalogGame, searchGames } from '../../../utils/gameCatalog';
import { GameArt } from '../../ui/GameArt';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { selectMyChosenStatus, useAuthStore } from '../../../stores/authStore';
import { useUIStore } from '../../../stores/uiStore';
import { useInstanceStore } from '../../../stores/instanceStore';
import { useSpaceStore } from '../../../stores/spaceStore';
import { Avatar } from '../../ui/Avatar';
import { DEFAULT_AVATARS, defaultBannerFor } from '../../../utils/defaultAvatars';

const ANIMATED_AVATAR_MAX_BYTES = 8 * 1024 * 1024;
import { ImageCropModal } from '../../ui/ImageCropModal';
import { DeleteAccountModal } from '../DeleteAccountModal';
import { api } from '../../../api/client';
import { useTransferStore } from '../../../stores/transferStore';
import { waitForTransferAttachment } from '../../../utils/waitForTransfer';
import { getAvatarGradient, adjustColor, mutedGradient, AVATAR_GRADIENT_MAP, BANNER_COLOR_PRESETS } from '../../../utils/gradients';
import { AVATAR_COLORS, CARD_STYLE_KEYS, GAME_COLLECTION_MAX, GAME_TITLE_MAX, isGameCollection, isGameApp, readGameCollection, sameGameCollection, readGameApps, sameGameApps, type GameApp, detachedHomeOf, readCardStyle, readCosmetics, sameCardStyle, sameProfileStyle, type CardStyle, type CosmeticsUpdate, type ProfileStyle, type UpdateUserRequest } from '@backspace/shared';
import { PASSWORD_MIN_LENGTH } from '@backspace/shared/src/constants';
import type { User, ChosenUserStatus, AvatarColor } from '@backspace/shared';
import { ProfileInventorySection } from './ProfileInventorySection';
import { ProfileStudio } from './ProfileStudio';
import { RecoveryEmailSection } from './RecoveryEmailSection';
import { describeError } from '../../../i18n/errors';
import { NewBadge, useNewFeature } from '../../ui/NewBadge';

const BIO_MAX_LENGTH = 190;

type CollectionDraft = { owner: string | undefined; before: string[]; games: string[]; gameApps: GameApp[] };

// Apply only explicit local additions/removals to the current canonical list.
// A remote auto-add must not be lost when the editor is open, even if it has
// a pending manual edit. An overfull merged list requires an explicit choice.
function collectionFor(user: User | null, draft: CollectionDraft | null) {
  const games = readGameCollection(user?.cosmetics);
  const gameApps = readGameApps(user?.cosmetics);
  if (!draft || draft.owner !== user?.id) return { games, gameApps };
  const kept = games.filter(title => !draft.before.includes(title) || draft.games.includes(title));
  const apps = gameApps.filter(app => kept.includes(app.title));
  for (const title of draft.games) {
    if (draft.before.includes(title)) continue;
    const app = draft.gameApps.find(game => game.title === title);
    if (kept.some(game => game.toLowerCase() === title.toLowerCase()) || (app && apps.some(game => game.id === app.id))) continue;
    kept.push(title);
    if (app) apps.push(app);
  }
  return { games: kept, gameApps: apps };
}

export function AccountPanel() {
  const { t } = useTranslation(['settings', 'common', 'social']);
  const user = useAuthStore((s) => s.user);
  // The chosen status lives on the account that owns it, which is not this
  // page's account when it is a replicated row (utils/selfStatus.ts).
  const savedStatus: ChosenUserStatus = useAuthStore(selectMyChosenStatus) ?? 'online';
  const updateProfile = useAuthStore((s) => s.updateProfile);

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [customStatus, setCustomStatus] = useState(user?.customStatus ?? '');
  const [status, setStatus] = useState<ChosenUserStatus>(savedStatus);
  const [bio, setBio] = useState(user?.bio ?? '');
  const [accentColor, setAccentColor] = useState<string | null>(user?.accentColor ?? null);
  const [avatarColorState, setAvatarColorState] = useState<AvatarColor | null>(user?.avatarColor ?? null);
  const [customHex, setCustomHex] = useState(user?.accentColor ?? '');
  const [profileStyle, setProfileStyle] = useState<ProfileStyle | null>(user?.profileStyle ?? null);
  const [card, setCard] = useState<CardStyle>(() => readCardStyle(user?.cosmetics));
  const [autoCollectGames, setAutoCollectGames] = useState(user?.autoCollectGames ?? false);
  const [collectionDraft, setCollectionDraft] = useState<CollectionDraft | null>(null);
  const { games, gameApps } = collectionFor(user, collectionDraft);
  const editCollection = (games: string[], gameApps: GameApp[]) => setCollectionDraft({ owner: user?.id, before: readGameCollection(user?.cosmetics), games, gameApps });
  const [gameTitle, setGameTitle] = useState('');
  const [remoteGames, setRemoteGames] = useState<{ query: string; owner: string; games: GameApp[] } | null>(null);
  const query = gameTitle.trim();
  const owner = user?.id;
  useEffect(() => {
    setRemoteGames(null);
    if (!owner || !query) return;
    let active = true;
    const timer = setTimeout(() => {
      api.games.search(query).then(result => {
        if (active) setRemoteGames({ query, owner, games: Array.isArray(result.games) ? result.games.filter(isGameApp) : [] });
      }).catch(() => { if (active) setRemoteGames(null); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, owner]);
  const remote = remoteGames?.query === query && remoteGames.owner === owner ? remoteGames.games : [];
  const match = catalogGame(query) ?? remote.find(game => game.title.toLowerCase() === query.toLowerCase());
  const nextGames = [...games, match?.title ?? query];
  const alreadyChosen = (game: GameApp) => games.some(title => (gameApps.find(app => app.title === title)?.id ?? catalogGame(title)?.id) === game.id);
  const canAddGame = isGameCollection(nextGames) && !(match && alreadyChosen(match));
  const options = [...searchGames(query, games), ...remote].filter((game, index, all) => all.findIndex(other => other.id === game.id) === index && !alreadyChosen(game) && isGameCollection([...games, game.title]));
  const savedUser = useRef(user);
  const previousSavedStatus = useRef(savedStatus);

  // Avatar upload state
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarFilename, setAvatarFilename] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarCropSrc, setAvatarCropSrc] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetsIsNew, markPresetsSeen] = useNewFeature('avatar-presets');
  // Bumped whenever the avatar draft is replaced or discarded, so a slower upload cannot land on top.
  const avatarOpRef = useRef(0);
  const bannerOpRef = useRef(0);

  // Banner upload state
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [bannerFilename, setBannerFilename] = useState<string | null>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerCropSrc, setBannerCropSrc] = useState<string | null>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const addToast = useUIStore((s) => s.addToast);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    const previous = savedUser.current;
    const changedAccount = previous?.id !== user.id;
    // Read now: the updaters below run on the next render, after the ref moved on.
    const previousStatus = previousSavedStatus.current;
    // Adopt remote changes only for untouched fields. WS presence/profile
    // updates from another tab must not silently discard any editor draft.
    setDisplayName(draft => changedAccount || draft === (previous?.displayName ?? '') ? user.displayName ?? '' : draft);
    setCustomStatus(draft => changedAccount || draft === (previous?.customStatus ?? '') ? user.customStatus ?? '' : draft);
    setStatus(draft => changedAccount || draft === previousStatus ? savedStatus : draft);
    setBio(draft => changedAccount || draft === (previous?.bio ?? '') ? user.bio ?? '' : draft);
    setAccentColor(draft => changedAccount || draft === (previous?.accentColor ?? null) ? user.accentColor ?? null : draft);
    setAvatarColorState(draft => changedAccount || draft === (previous?.avatarColor ?? null) ? user.avatarColor ?? null : draft);
    setCustomHex(draft => changedAccount || draft === (previous?.accentColor ?? '') ? user.accentColor ?? '' : draft);
    setProfileStyle(draft => changedAccount || sameProfileStyle(draft, previous?.profileStyle) ? user.profileStyle ?? null : draft);
    setAutoCollectGames(draft => changedAccount || draft === (previous?.autoCollectGames ?? false) ? user.autoCollectGames ?? false : draft);
    if (changedAccount) setCollectionDraft(null);
    if (changedAccount) { setGameTitle(''); setRemoteGames(null); }
    // Per field: a colour changed in another tab is adopted while a font edit here survives.
    setCard(draft => {
      const before = readCardStyle(previous?.cosmetics);
      const after = readCardStyle(user.cosmetics);
      if (changedAccount) return after;
      const next: CardStyle = {};
      for (const key of CARD_STYLE_KEYS) {
        const value = draft[key] === before[key] ? after[key] : draft[key];
        if (value !== undefined) (next as Record<string, unknown>)[key] = value;
      }
      return sameCardStyle(next, draft) ? draft : next;
    });
    // Clear uploads only on account switch or confirmation of our own save.
    // An unrelated user_updated never cancels a crop/upload preview.
    if (changedAccount) { avatarOpRef.current++; bannerOpRef.current++; setUploadingAvatar(false); setUploadingBanner(false); setPresetsOpen(false); }
    if (changedAccount || (avatarFilename !== null && (avatarFilename || null) === user.avatar)) {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      setAvatarPreview(null); setAvatarFilename(null);
    }
    if (changedAccount || (bannerFilename !== null && (bannerFilename || null) === user.banner)) {
      if (bannerPreview) URL.revokeObjectURL(bannerPreview);
      setBannerPreview(null); setBannerFilename(null);
    }
    savedUser.current = user;
    previousSavedStatus.current = savedStatus;
  }, [user, savedStatus]);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Delete account state
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const instances = useInstanceStore((s) => s.instances);
  const changePassword = useAuthStore((s) => s.changePassword);

  // ── Detached-account re-attach (fallback path, re-attach spec §3.4) ──
  // Explicit action shown only when this client also holds an active connection
  // to the account's home domain. Two-step armed confirm names both identities
  // before minting the proof. The primary/automatic path lives in instanceStore.
  const [reattachArmed, setReattachArmed] = useState(false);
  const [reattaching, setReattaching] = useState(false);
  const [reattachError, setReattachError] = useState<string | null>(null);

  // The home a detached account was federated from. A detached account is
  // homed on this instance, so `homeInstance` is null and only this names it.
  const formerHome = user ? detachedHomeOf(user) : null;

  const homeConnection = useMemo(() => {
    if (!formerHome) return null;
    const homeDomain = formerHome.replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase();
    return instances.find(
      (i) => i.status === 'connected'
        // Portless hostname — must agree with the server's extractDomain
        // (new URL(origin).hostname) so a ported home instance still matches.
        && new URL(i.origin).hostname.toLowerCase() === homeDomain,
    ) ?? null;
  }, [instances, formerHome]);

  const handleReattach = async () => {
    if (!homeConnection) return;
    if (!reattachArmed) {
      setReattachArmed(true);
      return;
    }
    setReattaching(true);
    setReattachError(null);
    try {
      // Target domain = THIS instance (where the detached account lives).
      // Portless hostname to match the server's extractDomain contract.
      const { token } = await homeConnection.api.auth.attachProof(window.location.hostname);
      const res = await api.users.reattach({ token });
      useAuthStore.getState().setUser(res.user);
      // Re-attach reconciled this (home) account's 1-on-1 DM federatedIds on the
      // server; refetch the home DM list so the split conversation collapses
      // without a reload.
      try { await useSpaceStore.getState().reloadDmsForOrigin(''); } catch { /* non-fatal */ }
      addToast(t('settings:account.detached.reattached', { username: homeConnection.username }), 'success', 3000);
    } catch (err) {
      setReattachError(err instanceof Error ? describeError(err) : t('settings:account.detached.reattachFailed'));
    } finally {
      setReattaching(false);
      setReattachArmed(false);
    }
  };

  if (!user) return null;

  const effectiveDisplayName = displayName.trim() || user.username;
  const effectiveAccent = accentColor;
  const effectiveAvatarColor = avatarColorState;

  // Change detection
  const hasChanges =
    displayName !== (user.displayName ?? '') ||
    customStatus !== (user.customStatus ?? '') ||
    status !== savedStatus ||
    bio !== (user.bio ?? '') ||
    (!user.homeInstance && autoCollectGames !== (user.autoCollectGames ?? false)) ||
    accentColor !== (user.accentColor ?? null) ||
    avatarColorState !== (user.avatarColor ?? null) ||
    avatarFilename !== null ||
    bannerFilename !== null ||
    !sameProfileStyle(profileStyle, user.profileStyle) ||
    !sameCardStyle(card, user.cosmetics) ||
    (!sameGameCollection(games, readGameCollection(user.cosmetics)) || !sameGameApps(gameApps, readGameApps(user.cosmetics)));

  // Compute banner display
  const currentBannerUrl = user.banner
    ? (user.banner.startsWith('http') ? user.banner : api.uploads.url(user.banner))
    : null;
  const displayBannerSrc = bannerPreview ?? (bannerFilename === '' ? null : currentBannerUrl);

  // Compute avatar display
  const currentAvatarSrc = user.avatar
    ? (user.avatar.startsWith('http') ? user.avatar : api.uploads.url(user.avatar))
    : null;
  const displayAvatarSrc = avatarPreview ?? (avatarFilename === '' ? null : currentAvatarSrc);

  // Banner fallback: accent gradient or avatar gradient (alpha baked into gradient colors)
  const bannerFallback = effectiveAccent
    ? mutedGradient(effectiveAccent, adjustColor(effectiveAccent, -40))
    : defaultBannerFor(user.homeUserId ?? user.id) ?? (() => {
        const g = getAvatarGradient(user.homeUserId ?? user.id, effectiveDisplayName, effectiveAvatarColor);
        return mutedGradient(g.from, g.to);
      })();

  // ── File selection handlers ──
  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Cropping re-encodes to a still image, so an animated GIF goes up as it is.
    if (file.type === 'image/gif') {
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      if (file.size > ANIMATED_AVATAR_MAX_BYTES) { setError(t('settings:account.profile.avatar.gifTooLarge', { mb: ANIMATED_AVATAR_MAX_BYTES / 1024 / 1024 })); return; }
      void runAvatarOp(async () => file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAvatarCropSrc(reader.result as string);
    reader.readAsDataURL(file);
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  const handleBannerSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // As with avatars: cropping would freeze an animated GIF, so it goes up unchanged.
    if (file.type === 'image/gif') {
      if (bannerInputRef.current) bannerInputRef.current.value = '';
      if (file.size > ANIMATED_AVATAR_MAX_BYTES) { setError(t('settings:account.profile.banner.gifTooLarge', { mb: ANIMATED_AVATAR_MAX_BYTES / 1024 / 1024 })); return; }
      void handleBannerCropComplete(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setBannerCropSrc(reader.result as string);
    reader.readAsDataURL(file);
    if (bannerInputRef.current) bannerInputRef.current.value = '';
  };

  // ── Crop complete handlers ──
  const uploadAvatarBlob = async (blob: Blob, op: number) => {
    const file = new File([blob], blob.type === 'image/gif' ? 'avatar.gif' : 'avatar.webp', { type: blob.type || 'image/webp' });
    const tid = await useTransferStore.getState().startUpload(file, { tray: false });
    const { filename } = await waitForTransferAttachment(tid);
    if (op !== avatarOpRef.current) return false;
    const previewUrl = URL.createObjectURL(blob);
    setAvatarPreview(previous => { if (previous) URL.revokeObjectURL(previous); return previewUrl; });
    setAvatarFilename(filename);
    return true;
  };

  const runAvatarOp = async (load: () => Promise<Blob>) => {
    const op = ++avatarOpRef.current;
    setUploadingAvatar(true);
    try {
      return await uploadAvatarBlob(await load(), op);
    } catch {
      if (op === avatarOpRef.current) setError(t('settings:account.profile.avatar.uploadFailed'));
      return false;
    } finally {
      if (op === avatarOpRef.current) setUploadingAvatar(false);
    }
  };

  const handleAvatarCropComplete = async (blob: Blob) => {
    setAvatarCropSrc(null);
    await runAvatarOp(async () => blob);
  };

  const handlePresetSelect = async (url: string) => {
    const done = await runAvatarOp(async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`preset ${response.status}`);
      return response.blob();
    });
    if (done) setPresetsOpen(false);
  };

  const handleBannerCropComplete = async (blob: Blob) => {
    // Bumped by remove/reset/account switch, so a slower upload cannot land on top.
    const op = ++bannerOpRef.current;
    setBannerCropSrc(null);
    const file = new File([blob], blob.type === 'image/gif' ? 'banner.gif' : 'banner.webp', { type: blob.type || 'image/webp' });
    setUploadingBanner(true);
    try {
      const tid = await useTransferStore.getState().startUpload(file, { tray: false });
      const { filename } = await waitForTransferAttachment(tid);
      if (op !== bannerOpRef.current) return;
      const previewUrl = URL.createObjectURL(blob);
      setBannerPreview(previous => { if (previous) URL.revokeObjectURL(previous); return previewUrl; });
      setBannerFilename(filename);
    } catch {
      if (op === bannerOpRef.current) setError(t('settings:account.profile.banner.uploadFailed'));
    } finally {
      if (op === bannerOpRef.current) setUploadingBanner(false);
    }
  };

  const handleRemoveAvatar = () => {
    avatarOpRef.current++;
    setUploadingAvatar(false);
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview(null);
    setAvatarFilename('');
  };

  const handleRemoveBanner = () => {
    bannerOpRef.current++;
    setUploadingBanner(false);
    if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    setBannerPreview(null);
    setBannerFilename('');
  };

  const handleSave = async () => {
    setError('');
    setIsLoading(true);
    try {
      const updates: UpdateUserRequest = {};
      if (displayName !== (user.displayName ?? '')) updates.displayName = displayName.trim();
      if (customStatus !== (user.customStatus ?? '')) updates.customStatus = customStatus.trim();
      if (status !== savedStatus) updates.status = status;
      if (bio !== (user.bio ?? '')) updates.bio = bio.trim();
      if (!user.homeInstance && autoCollectGames !== (user.autoCollectGames ?? false)) updates.autoCollectGames = autoCollectGames;
      if (accentColor !== (user.accentColor ?? null)) updates.accentColor = accentColor ?? '';
      if (avatarColorState !== (user.avatarColor ?? null)) updates.avatarColor = avatarColorState ?? '';
      if (avatarFilename !== null) updates.avatar = avatarFilename;
      if (bannerFilename !== null) updates.banner = bannerFilename;
      if (!sameProfileStyle(profileStyle, user.profileStyle)) updates.profileStyle = profileStyle;
      if (!sameCardStyle(card, user.cosmetics)) {
        // Send only the card fields edited here (null clears); the server merges them
        // per field. Collection items ride along unchanged from the latest saved record.
        const latest = useAuthStore.getState().user;
        const saved = readCosmetics(latest?.id === user.id ? latest.cosmetics : user.cosmetics);
        const savedCard = readCardStyle(user.cosmetics);
        const update: Record<string, unknown> = Object.fromEntries(Object.entries(saved ?? {}).filter(([key]) => key !== 'tag' && key !== 'games' && key !== 'gameApps' && !(CARD_STYLE_KEYS as readonly string[]).includes(key)));
        for (const key of CARD_STYLE_KEYS) if (card[key] !== savedCard[key]) update[key] = card[key] ?? null;
        updates.cosmetics = update as CosmeticsUpdate;
      }
      const latest = useAuthStore.getState().user;
      if (latest?.id !== user.id) return;
      const collection = collectionFor(latest, collectionDraft);
      if (!isGameCollection(collection.games)) { setError(t('social:profile.games.concurrentLimit', { max: GAME_COLLECTION_MAX })); return; }
      if (!sameGameCollection(collection.games, readGameCollection(latest.cosmetics)) || !sameGameApps(collection.gameApps, readGameApps(latest.cosmetics))) {
        updates.expectedGames = { games: readGameCollection(latest.cosmetics), gameApps: readGameApps(latest.cosmetics) };
        updates.cosmetics = { ...updates.cosmetics, games: collection.games, ...(collection.gameApps.length || readGameApps(latest.cosmetics).length ? { gameApps: collection.gameApps } : {}) };
      }
      await updateProfile(updates);
      const saved = useAuthStore.getState().user;
      if (saved?.id === user.id) {
        // The submitted strings are trimmed by the existing save contract.
        // Reconcile that acknowledgement, but preserve edits made while awaiting.
        setDisplayName(draft => draft === displayName ? saved.displayName ?? '' : draft);
        setCustomStatus(draft => draft === customStatus ? saved.customStatus ?? '' : draft);
        setBio(draft => draft === bio ? saved.bio ?? '' : draft);
        setAutoCollectGames(draft => draft === autoCollectGames ? saved.autoCollectGames ?? false : draft);
        setCollectionDraft(draft => draft === collectionDraft ? null : draft);
      }
      addToast(t('settings:account.save.updated'), 'success', 2000);
    } catch (err) {
      setError(err instanceof Error ? describeError(err) : t('settings:account.save.failed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordError('');

    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(t('settings:account.password.tooShort', { min: PASSWORD_MIN_LENGTH }));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t('settings:account.password.mismatch'));
      return;
    }

    setPasswordLoading(true);
    try {
      await changePassword(currentPassword, newPassword);
      addToast(t('settings:account.password.changed'), 'success', 2000);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPasswordError(err instanceof Error ? describeError(err) : t('settings:account.password.changeFailed'));
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleReset = () => {
    setProfileStyle(user.profileStyle ?? null);
    setCard(readCardStyle(user.cosmetics));
    setCollectionDraft(null);
    setAutoCollectGames(user.autoCollectGames ?? false);
    setGameTitle('');
    setDisplayName(user.displayName ?? '');
    setCustomStatus(user.customStatus ?? '');
    setStatus(savedStatus);
    setBio(user.bio ?? '');
    setAccentColor(user.accentColor ?? null);
    setAvatarColorState(user.avatarColor ?? null);
    setCustomHex(user.accentColor ?? '');
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    avatarOpRef.current++;
    bannerOpRef.current++;
    setUploadingAvatar(false);
    setUploadingBanner(false);
    setAvatarPreview(null);
    setAvatarFilename(null);
    setBannerPreview(null);
    setBannerFilename(null);
    setError('');
  };

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-txt-primary mb-6">{t('settings:account.title')}</h2>
      {formerHome && (
        <div className="rounded-lg bg-accent-amber/10 border border-accent-amber/25 px-3.5 py-3 text-xs text-txt-secondary leading-relaxed mb-4">
          <span className="font-medium text-txt-primary">{t('settings:account.detached.notice')}</span>{' '}
          {t('settings:account.detached.explanation', { homeInstance: formerHome })}
          {homeConnection && (
            <>
              {' '}{t('settings:account.detached.reattachHint', { username: homeConnection.username, homeInstance: formerHome })}
              <button
                type="button"
                onClick={handleReattach}
                disabled={reattaching}
                className="mt-2 block rounded-md bg-accent-amber/20 hover:bg-accent-amber/30 disabled:opacity-50 text-txt-primary px-3 py-1.5 text-xs font-medium transition-colors"
              >
                {reattaching
                  ? t('settings:account.detached.reattaching')
                  : reattachArmed
                    ? t('settings:account.detached.reattachConfirm', { username: homeConnection.username })
                    : t('settings:account.detached.reattachButton', { homeInstance: formerHome })}
              </button>
              {reattachError && <div className="mt-1.5 text-accent-rose">{reattachError}</div>}
            </>
          )}
        </div>
      )}
      {/* ── Profile Customization ── */}
      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
          {t('settings:account.profile.sectionTitle')}
        </div>

        <ProfileStudio
          user={{ ...user, displayName: effectiveDisplayName, customStatus, status, bio, accentColor, avatarColor: effectiveAvatarColor }}
          style={profileStyle} onChange={setProfileStyle}
          card={card} onCardChange={setCard}
          onReset={() => { setProfileStyle(null); setCard({}); setAccentColor(null); setCustomHex(''); setAvatarColorState(null); }}
          bannerSrc={displayBannerSrc} bannerFallback={bannerFallback}
          avatarSrc={displayAvatarSrc}
        >

        {/* Upload controls */}
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-4">
          {/* Avatar upload */}
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.profile.avatar.label')}</label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                aria-label={t('settings:account.profile.avatar.change')}
                className="relative group"
              >
                <div className="w-[64px] h-[64px] rounded-full overflow-hidden">
                  {displayAvatarSrc ? (
                    <img src={displayAvatarSrc} alt={t('settings:account.profile.avatar.alt')} className="w-full h-full object-cover" />
                  ) : (
                    <Avatar
                      src={null}
                      name={effectiveDisplayName}
                      size={64}
                      userId={user.homeUserId ?? user.id}
                      user={{ ...user, avatarColor: effectiveAvatarColor } as User}
                    />
                  )}
                </div>
                <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                {uploadingAvatar && (
                  <div className="absolute inset-0 rounded-full bg-black/60 flex items-center justify-center">
                    <svg className="animate-spin w-5 h-5 text-white" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  </div>
                )}
              </button>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="text-xs text-accent-primary hover:underline text-left"
                >
                  {t('settings:account.profile.avatar.change')}
                </button>
                <button
                  type="button"
                  onClick={() => { markPresetsSeen(); setPresetsOpen(open => !open); }}
                  disabled={uploadingAvatar}
                  aria-expanded={presetsOpen}
                  className="text-xs text-accent-primary hover:underline text-left"
                >
                  {t('settings:account.profile.avatar.presets')}
                  {presetsIsNew && <NewBadge inline className="ml-1.5" />}
                </button>
                {(displayAvatarSrc || user.avatar) && avatarFilename !== '' && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    className="text-xs text-txt-danger hover:underline text-left"
                  >
                    {t('common:actions.remove')}
                  </button>
                )}
              </div>
            </div>
            {presetsOpen && (
              <div role="group" aria-label={t('settings:account.profile.avatar.presets')} className="mt-3 grid grid-cols-8 gap-2 max-h-[208px] overflow-y-auto p-1">
                {DEFAULT_AVATARS.map(({ id, url }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void handlePresetSelect(url)}
                    disabled={uploadingAvatar}
                    aria-label={t('settings:account.profile.avatar.presetItem', { n: Number(id.slice(1)) })}
                    className="aspect-square rounded-full overflow-hidden ring-1 ring-white/10 hover:ring-2 hover:ring-accent-primary focus-visible:ring-2 focus-visible:ring-accent-primary transition-shadow"
                  >
                    <img src={url} alt="" loading="lazy" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarSelect}
              className="hidden"
            />
          </div>

          {/* Banner upload */}
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.profile.banner.label')}</label>
            <button
              type="button"
              onClick={() => bannerInputRef.current?.click()}
              disabled={uploadingBanner}
              className="relative group w-full h-[72px] rounded-lg overflow-hidden border border-white/[0.06]"
            >
              <div
                className="w-full h-full"
                style={displayBannerSrc
                  ? { backgroundImage: `url(${displayBannerSrc})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                  : { background: mutedGradient(
                      effectiveAccent ?? getAvatarGradient(user.homeUserId ?? user.id, effectiveDisplayName, effectiveAvatarColor).from,
                      effectiveAccent ? adjustColor(effectiveAccent, -40) : getAvatarGradient(user.homeUserId ?? user.id, effectiveDisplayName, effectiveAvatarColor).to,
                      0.5
                    ) }
                }
              />
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              {uploadingBanner && (
                <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                  <svg className="animate-spin w-5 h-5 text-white" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                </div>
              )}
            </button>
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                disabled={uploadingBanner}
                className="text-xs text-accent-primary hover:underline"
              >
                {t('settings:account.profile.banner.change')}
              </button>
              {(displayBannerSrc || user.banner) && bannerFilename !== '' && (
                <button
                  type="button"
                  onClick={handleRemoveBanner}
                  className="text-xs text-txt-danger hover:underline"
                >
                  {t('common:actions.remove')}
                </button>
              )}
            </div>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              onChange={handleBannerSelect}
              className="hidden"
            />
          </div>

          {/* Avatar Color */}
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.profile.avatarColor.label')}</label>
            <div className="flex gap-2">
              {AVATAR_COLORS.map((key) => {
                const entry = AVATAR_GRADIENT_MAP[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAvatarColorState(key)}
                    className="w-7 h-7 rounded-full border-2 transition-all hover:scale-110"
                    style={{
                      background: entry.gradient,
                      borderColor: avatarColorState === key ? 'white' : 'transparent',
                      boxShadow: avatarColorState === key ? `0 0 0 2px ${entry.glow}40` : 'none',
                    }}
                    title={t(`common:colors.${key}`)}
                    aria-label={t(`common:colors.${key}`)}
                  />
                );
              })}
            </div>
          </div>

          {/* Banner Color */}
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.profile.bannerColor.label')}</label>
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {[0, 1, 2].map((row) =>
                BANNER_COLOR_PRESETS.map((family) => {
                  const color = family[row]!;
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => { setAccentColor(color); setCustomHex(color); }}
                      className="w-7 h-7 rounded-full border-2 transition-all hover:scale-110"
                      style={{
                        backgroundColor: color,
                        borderColor: accentColor === color ? 'white' : 'transparent',
                        boxShadow: accentColor === color ? `0 0 0 2px ${color}40` : 'none',
                      }}
                      title={color}
                    />
                  );
                })
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customHex}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomHex(val);
                  if (/^#[0-9a-fA-F]{6}$/.test(val)) {
                    setAccentColor(val);
                  }
                }}
                placeholder={t('settings:account.profile.bannerColor.hexPlaceholder')}
                className="input-standard w-24 px-2 py-1.5 text-xs font-mono"
                maxLength={7}
              />
              {accentColor && (
                <div
                  className="w-6 h-6 rounded-full border border-white/10 flex-shrink-0"
                  style={{ backgroundColor: accentColor }}
                />
              )}
              {accentColor && (
                <button
                  type="button"
                  onClick={() => { setAccentColor(null); setCustomHex(''); }}
                  className="text-xs text-txt-tertiary hover:text-txt-secondary transition-colors"
                >
                  {t('common:actions.clear')}
                </button>
              )}
            </div>
          </div>

          {/* Bio */}
          <div>
            <label htmlFor="account-profile-bio" className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.profile.bio.label')}</label>
            <div className="relative">
              <textarea
                id="account-profile-bio"
                value={bio}
                onChange={(e) => {
                  if (e.target.value.length <= BIO_MAX_LENGTH) setBio(e.target.value);
                }}
                rows={3}
                placeholder={t('settings:account.profile.bio.placeholder')}
                className="input-standard w-full resize-none"
                maxLength={BIO_MAX_LENGTH}
              />
              <span className="absolute bottom-2 right-2 text-[10px] text-txt-tertiary">
                {t('settings:account.profile.bio.counter', { used: bio.length, max: BIO_MAX_LENGTH })}
              </span>
            </div>
          </div>
        </div>

      {/* ── Existing account identity controls, inside the same workbench ── */}
      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">{t('settings:account.details.sectionTitle')}</div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-4">
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.details.status.label')}</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ChosenUserStatus)}
              className="input-standard w-full appearance-none"
            >
              <option value="online">{t('common:states.online')}</option>
              <option value="idle">{t('common:states.idle')}</option>
              <option value="dnd">{t('common:states.doNotDisturb')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="account-profile-name" className="block text-xs text-txt-secondary mb-1.5">{t('common:labels.displayName')}</label>
            <input
              type="text"
              id="account-profile-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="input-standard w-full"
            />
          </div>

          <div>
            <label htmlFor="account-profile-custom-status" className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.details.customStatus.label')}</label>
            <input
              type="text"
              id="account-profile-custom-status"
              value={customStatus}
              onChange={(e) => setCustomStatus(e.target.value)}
              className="input-standard w-full"
              placeholder={t('settings:account.details.customStatus.placeholder')}
            />
          </div>
        </div>
      </div>

        </ProfileStudio>
      </div>

      <ProfileInventorySection key={user.id} user={user} />

      <section className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-2">
        <label htmlFor="account-game-title" className="block text-sm font-semibold">{t('social:profile.games.title')}</label>
        <p className="text-xs text-txt-secondary">{t('social:profile.games.hint', { max: GAME_COLLECTION_MAX, length: GAME_TITLE_MAX })}</p>
        {!user.homeInstance && <>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="accent-accent-primary" checked={autoCollectGames} aria-describedby="account-auto-games-hint" onChange={event => setAutoCollectGames(event.target.checked)} />
          {t('social:profile.games.autoCollect')}
        </label>
        <p id="account-auto-games-hint" className="text-xs text-txt-secondary">{t('social:profile.games.autoCollectHint', { max: GAME_COLLECTION_MAX })}</p>
        </>}
        {games.length > GAME_COLLECTION_MAX && <p role="alert" className="text-xs text-txt-danger">{t('social:profile.games.concurrentLimit', { max: GAME_COLLECTION_MAX })}</p>}
        <ul className="space-y-1">
          {games.map(title => <li key={title} className="flex items-center gap-2">
            <GameArt title={title} id={gameApps.find(game => game.title === title)?.id} /><span className="flex-1 break-all text-sm">{title}</span>
            <button type="button" className="text-xs text-txt-secondary hover:text-txt-primary" aria-label={`${t('common:actions.remove')}: ${title}`} onClick={() => { editCollection(games.filter(game => game !== title), gameApps.filter(game => game.title !== title)); }}>{t('common:actions.remove')}</button>
          </li>)}
        </ul>
        <form className="flex gap-2" onSubmit={event => {
          event.preventDefault();
          if (canAddGame) { editCollection(nextGames, match ? [...gameApps, { id: match.id, title: match.title }] : gameApps); setGameTitle(''); }
        }}>
          <input id="account-game-title" className="input-standard flex-1 min-w-0" value={gameTitle} maxLength={GAME_TITLE_MAX} disabled={games.length >= GAME_COLLECTION_MAX} onChange={event => setGameTitle(event.target.value)} />
          <button type="submit" className="px-3 rounded bg-accent-primary text-white disabled:opacity-40" disabled={!canAddGame}>{t('common:actions.add')}</button>
        </form>
        {games.length < GAME_COLLECTION_MAX && options.map(game => (
          <button key={game.id} type="button" className="flex items-center gap-2 w-full text-left rounded px-2 py-1 hover:bg-white/10 focus-visible:outline" onClick={() => {
            editCollection([...games, game.title], [...gameApps, { id: game.id, title: game.title }]);
            setGameTitle('');
          }}><GameArt title={game.title} id={game.id} /><span>{game.title}</span></button>
        ))}
      </section>

      {/* ── Password ── */}
      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">{t('common:labels.password')}</div>
        <form onSubmit={(e) => { e.preventDefault(); handleChangePassword(); }} className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-3">
          <input type="text" autoComplete="username" value={user.username} readOnly tabIndex={-1} className="sr-only" />
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.password.current.label')}</label>
            <div className="relative">
              <input
                type={showCurrentPassword ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-standard w-full pr-10"
                placeholder={t('settings:account.password.current.placeholder')}
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                aria-label={showCurrentPassword ? t('settings:account.password.hide') : t('settings:account.password.show')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-txt-tertiary hover:text-txt-secondary transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  {showCurrentPassword ? (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                  ) : (
                    <>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.password.new.label')}</label>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-standard w-full pr-10"
                placeholder={t('settings:account.password.new.placeholder', { min: PASSWORD_MIN_LENGTH })}
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(!showNewPassword)}
                aria-label={showNewPassword ? t('settings:account.password.hide') : t('settings:account.password.show')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-txt-tertiary hover:text-txt-secondary transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  {showNewPassword ? (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                  ) : (
                    <>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">{t('settings:account.password.confirm.label')}</label>
            <input
              type="password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="input-standard w-full"
              placeholder={t('settings:account.password.confirm.placeholder')}
              autoComplete="new-password"
            />
          </div>

          {passwordError && (
            <div className="p-2 bg-accent-rose/10 border border-accent-rose/30 rounded text-txt-danger text-xs">{passwordError}</div>
          )}
          <button
            type="submit"
            disabled={passwordLoading || !currentPassword || !newPassword || !confirmNewPassword}
            className="px-4 py-2 bg-accent-primary hover:bg-accent-primary/80 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {passwordLoading ? t('settings:account.password.submitting') : t('settings:account.password.submit')}
          </button>
        </form>
      </div>

      {!user.homeInstance && <RecoveryEmailSection key={`recovery:${user.id}`} username={user.username} />}

      {/* ── Danger Zone ── */}
      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">{t('common:labels.dangerZone')}</div>
        <div className="rounded-lg bg-accent-rose/5 border border-accent-rose/20 p-3.5">
          <p className="text-sm text-txt-secondary mb-3">
            {t('settings:account.danger.description')}
          </p>
          <button
            onClick={() => setShowDeleteModal(true)}
            className="px-4 py-2 bg-accent-rose hover:bg-accent-rose/80 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {t('settings:account.danger.deleteButton')}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-2 bg-accent-rose/10 border border-accent-rose/30 rounded text-txt-danger text-sm">{error}</div>
      )}

      {hasChanges && (
        <div className="sticky bottom-0 z-10 pointer-events-none">
          <div className="flex justify-center pt-3 pb-1">
            <div className="glass-bubble rounded-full px-4 py-2 flex items-center gap-2 animate-slide-up pointer-events-auto">
              <button
                onClick={handleReset}
                className="px-3 py-1 text-sm text-txt-tertiary hover:text-txt-secondary transition-colors"
              >
                {t('common:actions.reset')}
              </button>
              <button
                onClick={handleSave}
                disabled={isLoading || uploadingAvatar || uploadingBanner || games.length > GAME_COLLECTION_MAX}
                className="px-3 py-1.5 bg-accent-primary hover:bg-accent-primary/80 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-50"
              >
                {isLoading ? t('common:states.saving') : t('common:actions.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Crop Modals */}
      <ImageCropModal
        isOpen={avatarCropSrc !== null}
        onClose={() => setAvatarCropSrc(null)}
        imageSrc={avatarCropSrc ?? ''}
        onCropComplete={handleAvatarCropComplete}
        title={t('settings:account.profile.avatar.cropTitle')}
        cropShape="round"
        aspectRatio={1}
        maxOutputDimension={256}
      />
      <ImageCropModal
        isOpen={bannerCropSrc !== null}
        onClose={() => setBannerCropSrc(null)}
        imageSrc={bannerCropSrc ?? ''}
        onCropComplete={handleBannerCropComplete}
        title={t('settings:account.profile.banner.cropTitle')}
        cropShape="rect"
        aspectRatio={3}
        maxOutputDimension={1280}
      />

      <DeleteAccountModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
      />
    </div>
  );
}
