import { catalogGame } from '../../utils/gameCatalog';
import iconIds from '../../utils/gameIconIds.json';
import { SpaceTagChip } from './SpaceTagChip';
import { profilePresentation } from '../../utils/profilePresentation';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormatters } from '../../i18n/formatters';
import { useNavigate } from 'react-router-dom';
import { MAX_MESSAGE_LENGTH, readGameApps, readGameCollection, type User } from '@backspace/shared';
import { Avatar } from '../ui/Avatar';
import { Username } from '../ui/Username';
import { ProfileBio } from './ProfileBio';
import { useSpaceStore } from '../../stores/spaceStore';
import { api } from '../../api/client';
import { useSelfIdentity } from '../../stores/authStore';
import { openDirectMessage } from '../../utils/openDirectMessage';
import { describeError } from '../../i18n/errors';
import { useUIStore, type ProfileMemberContext } from '../../stores/uiStore';
import { getAvatarGradient, adjustColor, mutedGradient } from '../../utils/gradients';
import { defaultBannerFor } from '../../utils/defaultAvatars';
import { isMine, parseFederatedUsername } from '../../utils/identity';
import { useCanonicalUserView } from '../../utils/userViewLookup';
import { loadFederatedMutuals, type TaggedMutualFriend } from '../../utils/mutuals';
import { replaceEmojiShortcodes, useEmojiShortcodeNames } from '../../utils/emojiShortcodes';
import { computeFloatingPosition, type AnchorRect, type Placement } from '../../hooks/useFloatingPosition';
import { useProfileMemberRoles } from '../../hooks/useProfileMember';
import { useShownStatus } from '../../hooks/useShownStatus';
import { viewerCanEditMemberRoles } from '../../utils/roleHierarchy';
import { ProfileRoles } from './ProfileRoles';
import { ProfileBadges } from './ProfileBadges';
import { ProfileSpaceNickname } from './ProfileSpaceNickname';

/** Gap between the card and the element it was opened from. */
/** Faces shown in the mutual friends stack; the count says the rest. */
const MUTUAL_STACK = 3;
/** Counts card openings, so a late send can tell whether its card is still the one showing. */
let openings = 0;
const ANCHOR_OFFSET = 8;

interface UserProfilePopoutProps {
  user: User;
  /** The instance that issued `user` ('' = the page's own). */
  origin: string;
  onClose: () => void;
  /** Rect of the element the card was opened from. */
  anchor: AnchorRect;
  placement?: Placement;
  /** The space member the card was opened for; shows their roles in that space. */
  member?: ProfileMemberContext | null;
}

export function UserProfilePopout({ user: propUser, origin, onClose, anchor, placement = 'right', member = null }: UserProfilePopoutProps) {
  useEmojiShortcodeNames();
  const { t } = useTranslation(['social', 'common']);
  const navigate = useNavigate();
  const f = useFormatters();
  const openModal = useUIStore((s) => s.openModal);
  const addToast = useUIStore((s) => s.addToast);
  // How this person looks at best (the userViews cache). The prop can be a
  // copy from another instance; the cache surfaces their home's view. The
  // row's identity fields and `origin` stay what every request below uses.
  const user = useCanonicalUserView(propUser, origin);
  const { baseName, domain } = parseFederatedUsername(user.username);
  const displayName = user.displayName ?? baseName;
  const presentation = profilePresentation(user);
  const shownStatus = useShownStatus(user, origin, user.status);
  const self = useSelfIdentity();
  const isYou = isMine(user, origin, self);

  const roles = useProfileMemberRoles(member);
  const isMobile = useUIStore((s) => s.isMobile);
  // Edit Roles opens the member role editor, which is desktop-only. It is
  // offered by the rule the editor gates with (permissions.md, "Role
  // hierarchy"), read from the loaded space the card was opened in.
  const canEditRoles = useSpaceStore((s) => {
    if (!member || s.currentSpaceId !== member.spaceId) return false;
    const space = s.spaces.find((sp) => sp.id === member.spaceId);
    const target = s.members.find((m) => m.userId === member.userId);
    if (!space || !target) return false;
    return viewerCanEditMemberRoles(space, s.members, s.roles, s.spacePermissions.get(space.id), target);
  }) && !isMobile;

  const [mutuals, setMutuals] = useState<{ friends: TaggedMutualFriend[]; spaces: number } | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  // Set before the first await: a second Enter in the same frame must not send twice.
  const sendLock = useRef(false);
  // Which card is showing; a send finishing after it closed or changed must not close or navigate.
  const openCard = useRef(0);
  const cardKey = `${origin}:${user.id}`;
  useEffect(() => {
    // Each person shown is a new opening: its field starts empty and unlocked.
    const opening = ++openings;
    openCard.current = opening;
    setMessage('');
    setSending(false);
    sendLock.current = false;
    return () => { if (openCard.current === opening) openCard.current = 0; };
  }, [cardKey]);

  useEffect(() => {
    let active = true;
    loadFederatedMutuals(user.id, user.homeUserId)
      .then((data) => { if (active) setMutuals({ friends: data.mutualFriends, spaces: data.mutualSpaces.length }); })
      .catch(() => {});
    return () => { active = false; };
  }, [user.id, user.homeUserId]);

  // Placed off the card's *measured* size rather than a guessed height: the card
  // grows with the bio, the custom status and the mutuals row, so any constant
  // here would cut tall cards off at the bottom of the viewport.
  const cardRef = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const place = () => {
      const { width, height } = card.getBoundingClientRect();
      // 'start': the card's top edge lines up with the row it came from, the
      // way it always has — centring a tall card on a 32px avatar would drag it
      // up over unrelated content.
      const next = computeFloatingPosition(anchor, width, height, placement, ANCHOR_OFFSET, 'start');
      setPlaced((prev) =>
        prev && prev.top === next.top && prev.left === next.left
          ? prev
          : { top: next.top, left: next.left },
      );
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(card);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [anchor, placement]);

  // Typed text is sent straight into the conversation; an empty field just opens it.
  const handleSendMessage = async () => {
    if (sendLock.current) return;
    sendLock.current = true;
    const startedOn = openCard.current;
    const text = message.trim();
    setSending(true);
    const release = () => {
      if (openCard.current !== startedOn) return;
      sendLock.current = false;
      setSending(false);
    };
    let rowId: string;
    try {
      rowId = await openDirectMessage(user, origin);
    } catch (err) {
      release();
      addToast(t('social:sendMessage.failed', { reason: describeError(err) }), 'warning');
      return;
    }
    if (text) {
      try {
        const { useChatStore } = await import('../../stores/chatStore');
        await useChatStore.getState().sendMessage(rowId, text, undefined, { withReply: false });
      } catch (err) {
        // The text joins the conversation's draft instead of replacing it.
        try {
          const { useComposerStore } = await import('../../stores/composerStore');
          const composer = useComposerStore.getState();
          const current = composer.get(rowId).draftText;
          composer.setDraft(rowId, text + (current ? '\n' + current : ''));
        } catch {
          // Nowhere to keep it: leave the card open with the text still typed.
          addToast(describeError(err), 'warning');
          release();
          return;
        }
        addToast(describeError(err), 'warning');
      }
    }
    release();
    if (openCard.current !== startedOn) return;
    useUIStore.getState().setShowDms(true);
    onClose();
    navigate(`/channels/@me/${rowId}`);
  };

  const handleViewMutualFriends = () => {
    onClose();
    openModal('userProfile', { userId: user.id, user, origin, member, tab: 'friends' });
  };

  const handleViewFullProfile = () => {
    onClose();
    openModal('userProfile', { userId: user.id, user, origin, member });
  };

  const games = readGameCollection(user.cosmetics);
  const gameApps = readGameApps(user.cosmetics);
  const handleViewGames = () => {
    onClose();
    openModal('userProfile', { userId: user.id, user, origin, member, tab: 'games' });
  };

  const handleEditRoles = () => {
    if (!member) return;
    onClose();
    openModal('memberRoles', { spaceId: member.spaceId, userId: member.userId });
  };

  const handleAvatarClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleViewFullProfile();
  };

  // Banner display. Another instance's assets arrive as absolute URLs
  // (`normalizeUserAssets`); a bare filename is the page's own instance's.
  const bannerSrc = user.banner
    ? (user.banner.startsWith('http') || user.banner.startsWith('/') ? user.banner : api.uploads.url(user.banner))
    : null;
  const bannerFallback = user.accentColor
    ? mutedGradient(user.accentColor, adjustColor(user.accentColor, -40))
    : defaultBannerFor(user.homeUserId ?? user.id) ?? (() => {
        const g = getAvatarGradient(user.homeUserId ?? user.id, displayName, user.avatarColor);
        return mutedGradient(g.from, g.to);
      })();

  // Parked off-screen for the one layout pass before the card knows how tall it
  // is; `useLayoutEffect` places it before the browser paints, so it never
  // renders visibly in the wrong spot.
  const cardStyle = placed ?? { top: -9999, left: -9999 };

  return (
    <div
      ref={cardRef}
      data-user-profile-popout
      className={`fixed z-[200] w-[304px] max-w-[calc(var(--app-vw)*100_-_24px)] rounded-[12px] max-h-[calc(var(--app-vh)*100_-_24px)] overflow-x-hidden overflow-y-auto animate-fade-in select-none glass-modal ${presentation.className}`}
      style={{ ...cardStyle, ...presentation.style }}
    >
      <span aria-hidden="true" className="cosmetic-fx"><i /></span>
      {/* Banner */}
      <div
        className="neon-banner h-[80px] rounded-t-[12px]"
        data-default-banner={(!bannerSrc && !presentation.banner && !user.accentColor) || undefined}
        style={bannerSrc
          ? { backgroundImage: `url(${bannerSrc})`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : { background: presentation.banner ?? bannerFallback }
        }
      />

      {/* Body */}
      <div className="px-3 pb-3 relative">
        {/* Avatar */}
        {/* The picture escalates to the full profile — the card is a preview, and
            clicking the face is the obvious way to ask for the whole thing. It
            deliberately does NOT reopen the card (see issue #37). */}
        <Avatar
          src={user.avatar}
          name={displayName}
          size={80}
          status={shownStatus}
          userId={user.homeUserId ?? user.id}
          user={user}
          profileFrame={presentation.frame}
          onClick={handleAvatarClick}
          ring={{ width: 4, color: 'rgba(20,20,26,0.85)' }}
          className="mt-[-44px] mb-2"
        />

        {/* Name & info */}
        <div>
          <ProfileSpaceNickname member={member} />
          <span className="profile-name text-[16px] font-semibold leading-tight break-words">{displayName}</span>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-txt-tertiary break-all">
            <Username username={user.username} showAt className="text-[13px] text-txt-tertiary" />
            <SpaceTagChip tag={user.cosmetics?.tag} />
          </div>
          <ProfileBadges user={user} compact className="mt-2" />
        </div>

        {/* Member since + Mutuals */}
        <div className="space-y-1.5 mt-2">
          <div>
            <span className="text-[11px] uppercase tracking-wide font-semibold text-txt-tertiary">
              {t('social:profile.memberSince')}
            </span>
            <span className="text-[12px] text-txt-secondary ml-2">
              {f.formatMediumDate(user.createdAt)}
            </span>
          </div>
          {mutuals && (mutuals.friends.length > 0 || mutuals.spaces > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-txt-tertiary">
              {mutuals.friends.length > 0 && (
                <button type="button" onClick={handleViewMutualFriends} data-mutual-friends
                  className="inline-flex items-center gap-1.5 rounded-md hover:text-txt-secondary focus-visible:text-txt-secondary">
                  <span aria-hidden="true" className="profile-mutual-stack flex">
                    {mutuals.friends.slice(0, MUTUAL_STACK).map((friend) => (
                      <Avatar key={`${friend._instanceOrigin}:${friend.id}`} src={friend.avatar}
                        name={friend.displayName ?? parseFederatedUsername(friend.username).baseName}
                        size={18} user={friend} userId={friend.homeUserId ?? friend.id}
                        ring={{ width: 2, color: 'rgba(20,20,26,0.9)' }} />
                    ))}
                  </span>
                  <span>{t('social:mutuals.friends', { count: mutuals.friends.length })}</span>
                </button>
              )}
              {mutuals.friends.length > 0 && mutuals.spaces > 0 && (
                <span aria-hidden="true">&middot;</span>
              )}
              {mutuals.spaces > 0 && (
                <span>{t('social:mutuals.spaces', { count: mutuals.spaces })}</span>
              )}
            </div>
          )}
        </div>

          {user.customStatus && (
            <div className="profile-custom-status text-[13px] text-txt-secondary italic mt-1">
              {replaceEmojiShortcodes(user.customStatus)}
            </div>
          )}

        {/* Bio */}
        {user.bio && (
          <>
            <div className="border-t border-white/[0.06] my-3" />
            <div>
              <span className="text-[11px] uppercase tracking-wide font-semibold text-txt-tertiary">
                {t('social:profile.aboutMe')}
              </span>
              <ProfileBio bio={user.bio} />
            </div>
          </>
        )}

        {games.length > 0 && (
          <button type="button" onClick={handleViewGames}
            aria-label={`${t('social:profile.games.title')}: ${games.slice(0, 4).join(', ')}`}
            className="mt-2 bg-white/[0.05] w-full flex items-center justify-between gap-2 rounded-md px-1 py-1.5 text-left text-[13px] font-medium hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary">
            <span>{t('social:profile.games.title')}</span>
            <span className="flex gap-1" aria-hidden="true">
              {games.slice(0, 4).map(title => {
                const id = gameApps.find(app => app.title === title)?.id ?? catalogGame(title)?.id;
                return (
                <span key={title} title={title} className="relative overflow-hidden flex h-6 w-6 shrink-0 items-center justify-center rounded bg-white/[0.10] text-[10px] font-semibold text-txt-primary">
                  {title.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()}
                  {id && iconIds.includes(id) && <img src={`/game-icons/${id}.webp`} alt="" width={24} height={24} className="absolute inset-0" onError={e => { e.currentTarget.hidden = true; }} />}
                </span>
                );
              })}
            </span>
          </button>
        )}

        {roles.length > 0 && (
          <>
            <div className="border-t border-white/[0.06] my-3" />
            <ProfileRoles roles={roles} />
          </>
        )}


        {/* Actions. Nobody sends themselves a message. */}
        {!isYou && (
          <form className="profile-message mt-3 flex items-center gap-1 rounded-lg bg-black/25 border border-white/[0.08] focus-within:border-white/20 transition-colors"
            onSubmit={(event) => { event.preventDefault(); void handleSendMessage(); }}>
            <input
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              readOnly={sending}
              placeholder={t('social:profile.messagePlaceholder', { name: displayName })}
              aria-label={t('social:profile.messagePlaceholder', { name: displayName })}
              className="min-w-0 flex-1 bg-transparent px-3 py-2 text-[13px] text-txt-primary placeholder:text-txt-tertiary outline-none select-text"
            />
            <button type="submit" disabled={sending} aria-label={t('social:profile.sendMessage')} title={t('social:profile.sendMessage')}
              className="mr-1 inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-txt-secondary hover:text-txt-primary hover:bg-white/[0.08] disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.1 15 12 3.4 13.9z" />
              </svg>
            </button>
          </form>
        )}
        {canEditRoles && (
          <button
            onClick={handleEditRoles}
            className="w-full mt-1.5 py-2 rounded-lg text-[13px] font-medium text-txt-secondary hover:text-txt-primary bg-transparent hover:bg-white/[0.04] transition-colors"
          >
            {t('social:profile.editRoles')}
          </button>
        )}
        <button
          onClick={handleViewFullProfile}
          className="w-full mt-1.5 py-2 rounded-lg text-[13px] font-medium text-txt-tertiary hover:text-txt-secondary bg-transparent hover:bg-white/[0.04] transition-colors"
        >
          {t('social:profile.viewFull')}
        </button>
      </div>
    </div>
  );
}
