import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useUIStore } from '../../stores/uiStore';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { UserProfilePopout } from './UserProfilePopout';

/**
 * The desktop profile card opened through `openUserProfile`, with the
 * click-away backdrop behind it. Both portal through `usePortalContainer()`
 * like every overlay, so a card opened from inside an open `Modal` (the
 * Members tab of Group DM Settings) is appended after that dialog and draws
 * above it. Rendered in place, it would sit in the app root, which comes
 * before every portaled dialog in the document.
 */
export function UserProfilePopoutLayer() {
  const popout = useUIStore((s) => s.userProfilePopout);
  const closeUserProfile = useUIStore((s) => s.closeUserProfile);
  const portalContainer = usePortalContainer();
  const escapeRef = useRef<(() => boolean) | null>(null);
  const open = Boolean(popout.user && popout.anchor);

  // Escape closes the card first, never the dialog it was opened from; focus goes back where it was.
  useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      if (!escapeRef.current?.()) useUIStore.getState().closeUserProfile();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, [open]);

  if (!popout.user || !popout.anchor) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[200]"
        onClick={closeUserProfile}
      />
      <UserProfilePopout
        user={popout.user}
        origin={popout.origin}
        onClose={closeUserProfile}
        anchor={popout.anchor}
        placement={popout.placement}
        member={popout.member}
        escapeRef={escapeRef}
      />
    </>,
    portalContainer,
  );
}
