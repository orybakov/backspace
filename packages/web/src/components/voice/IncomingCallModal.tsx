import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVoiceStore } from '../../stores/voiceStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { parseFederatedUsername } from '../../utils/identity';
import { sendDmCallReject } from '../../utils/dmCall';
import { acceptIncomingDmCall } from '../../utils/voiceActions';
import { useCanonicalUserView } from '../../utils/userViewLookup';
import { Avatar } from '../ui/Avatar';
import { PhoneHangupIcon } from './PhoneHangupIcon';
import type { User } from '@backspace/shared';

/**
 * Decline the call ringing in: the decline goes where the ring came from,
 * with the ids it came with, and only the ring's slot clears. A call the
 * client is in keeps its own ids and origin.
 */
function declineRing(): void {
  const { incomingCall, setIncomingCall } = useVoiceStore.getState();
  if (!incomingCall) return;
  sendDmCallReject(incomingCall);
  setIncomingCall(null);
}

export function IncomingCallModal() {
  const incomingCall = useVoiceStore((s) => s.incomingCall);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-dismiss after 30 seconds
  useEffect(() => {
    if (incomingCall) {
      // Auto-reject after timeout
      timerRef.current = setTimeout(declineRing, 30000);
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [incomingCall]);

  const dmChannels = useSpaceStore((s) => s.dmChannels);

  const _FALLBACK_USER = { id: '', username: '', createdAt: 0, isAdmin: false, replicatedInstances: [] } as unknown as User;
  // Look up caller member before the early return so useCanonicalUserView is always called
  const _rawCallerMember = (() => {
    if (!incomingCall) return null;
    const dmChannel = dmChannels.find(d => d.id === incomingCall.dmChannelId);
    return dmChannel?.members.find(m => m.id === incomingCall.callerId) ?? null;
  })();
  const _callerOrigin = useSpaceStore((s) => (incomingCall?.dmChannelId ? s.channelOriginMap.get(incomingCall.dmChannelId) ?? '' : ''));
  const _canonicalCaller = useCanonicalUserView((_rawCallerMember as User | null) ?? _FALLBACK_USER, _callerOrigin);
  const callerMember = _rawCallerMember ? _canonicalCaller : null;

  if (!incomingCall) return null;

  const callerAvatarId = callerMember?.homeUserId ?? incomingCall.callerId;
  const { baseName: callerBaseName } = parseFederatedUsername(incomingCall.callerName);

  // Accepting arms the microphone and connects inside this tap (iOS needs
  // the gesture), and the call becomes active at once (`acceptIncomingDmCall`).
  const handleAccept = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    acceptIncomingDmCall();
  };

  const handleDecline = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    declineRing();
  };

  return (
    <IncomingCallDialog
      callerBaseName={callerBaseName}
      callerAvatar={callerMember?.avatar}
      callerAvatarColor={callerMember?.avatarColor}
      callerAvatarId={callerAvatarId}
      onAccept={handleAccept}
      onDecline={handleDecline}
    />
  );
}

function IncomingCallDialog({
  callerBaseName,
  callerAvatar,
  callerAvatarColor,
  callerAvatarId,
  onAccept,
  onDecline,
}: {
  callerBaseName: string;
  callerAvatar?: string | null;
  callerAvatarColor?: string | null;
  callerAvatarId: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { t } = useTranslation(['voice', 'common']);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const focusDialog = () => dialogRef.current?.focus({ preventScroll: true });
    const keepFocusInside = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialogRef.current?.contains(event.target)) focusDialog();
    };
    focusDialog();
    document.addEventListener('focusin', keepFocusInside);
    return () => {
      document.removeEventListener('focusin', keepFocusInside);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) onDecline();
      } else if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        if (buttons.length === 0) return;
        const current = buttons.findIndex((button) => button === document.activeElement);
        const next = event.shiftKey
          ? (current <= 0 ? buttons.length - 1 : current - 1)
          : (current + 1) % buttons.length;
        event.preventDefault();
        buttons[next]?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onDecline]);

  return (
    <div className="fixed inset-0 z-[350] flex items-center justify-center px-4">
      {/* Backdrop */}
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" />

      {/* Call card */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative glass-modal call-refraction rounded-lg w-full max-w-[340px] overflow-hidden animate-fade-in animate-slide-up outline-none"
      >
        {/* Liquid ripple orbs — soft radial gradients with blur */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {[0, 1.3, 2.6].map((delay, i) => (
            <div
              key={i}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[180px] h-[180px] rounded-full blur-xl animate-call-ripple"
              style={{
                animationDelay: `${delay}s`,
                background: 'radial-gradient(circle, rgba(134,239,172,0.18) 0%, rgba(134,239,172,0.06) 35%, rgba(134,239,172,0.02) 55%, transparent 70%)',
              }}
            />
          ))}
        </div>

        {/* Content */}
        <div className="relative z-[2] p-8 flex flex-col items-center gap-4">
          {/* Caller avatar */}
          <div className="rounded-full animate-call-glow">
            <Avatar
              src={callerAvatar}
              avatarColor={callerAvatarColor}
              userId={callerAvatarId}
              name={callerBaseName}
              size={80}
            />
          </div>

          {/* Caller info */}
          <div className="text-center">
            <h3 id={titleId} className="text-[20px] font-bold text-txt-primary">{callerBaseName}</h3>
            <p className="text-[14px] text-txt-tertiary mt-1">{t('voice:incomingCall.status')}</p>
          </div>

          {/* Action buttons */}
          <div className="grid w-full grid-cols-2 items-start gap-4 mt-2">
            {/* Decline */}
            <button
              type="button"
              onClick={onDecline}
              aria-label={t('common:actions.decline')}
              className="min-w-0 group flex flex-col items-center gap-2 text-sm font-medium text-txt-primary"
            >
              <span className="w-14 h-14 rounded-full bg-red-600 text-white flex items-center justify-center transition-colors group-hover:bg-red-500">
                <PhoneHangupIcon className="w-7 h-7" />
              </span>
              {t('common:actions.decline')}
            </button>

            {/* Accept */}
            <button
              type="button"
              onClick={onAccept}
              aria-label={t('common:actions.accept')}
              className="min-w-0 group flex flex-col items-center gap-2 text-sm font-medium text-txt-primary"
            >
              <span className="w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center transition-colors group-hover:bg-emerald-500 animate-call-button-glow">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
                </svg>
              </span>
              {t('common:actions.accept')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
