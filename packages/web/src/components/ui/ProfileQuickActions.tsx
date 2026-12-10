import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_MESSAGE_LENGTH } from '@backspace/shared';
import { EmojiPicker } from '../chat/EmojiPicker';

type Overlay = 'actions' | 'emoji';

/** The layer owns capture-phase Escape, so nested controls register their dismissal here. */
export function useProfileOverlayEscape(escapeRef: MutableRefObject<(() => boolean) | null> | undefined, cardKey: string) {
  const [active, setActive] = useState<Overlay | null>(null);
  const dismissRef = useRef<(() => void) | null>(null);
  useEffect(() => { setActive(null); }, [cardKey]);
  useLayoutEffect(() => {
    const escape = () => {
      if (!active || !dismissRef.current) return false;
      dismissRef.current();
      return true;
    };
    if (escapeRef) {
      escapeRef.current = escape;
      return () => { escapeRef.current = null; };
    }
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && escape()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, [active, escapeRef]);
  return { active, setActive, dismissRef };
}

type OverlayState = ReturnType<typeof useProfileOverlayEscape>;

function useOverlay(overlay: OverlayState, name: Overlay, restore: () => void) {
  const { active, setActive, dismissRef } = overlay;
  const root = useRef<HTMLDivElement>(null);
  const open = active === name;
  useLayoutEffect(() => {
    if (!open) return;
    dismissRef.current = () => { setActive(null); restore(); };
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => { dismissRef.current = null; document.removeEventListener('pointerdown', outside, true); };
  }, [open, setActive, dismissRef, restore]);
  return { root, open, close: () => { setActive(null); restore(); }, toggle: () => setActive(open ? null : name) };
}

export function ProfileQuickActions({ overlay, onViewProfile, onEditRoles }: { overlay: OverlayState; onViewProfile: () => void; onEditRoles?: () => void }) {
  const { t } = useTranslation(['social', 'dm']);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const { root, open, close, toggle } = useOverlay(overlay, 'actions', () => trigger.current?.focus());
  useLayoutEffect(() => { if (open) menu.current?.querySelector('button')?.focus(); }, [open]);
  return <div ref={root} className="absolute right-2 top-2 z-20">
    <button ref={trigger} type="button" aria-label={t('dm:memberRow.actions')} aria-haspopup="menu" aria-expanded={open} onClick={toggle}
      className="flex h-9 w-9 items-center justify-center rounded-lg bg-black/60 text-white hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
    </button>
    {open && <div ref={menu} role="menu" className="absolute right-0 top-full mt-1 w-max max-w-[240px] rounded-lg bg-surface-elevated shadow-lg p-1 border border-white/10" onKeyDown={event => {
      const items = Array.from(menu.current?.querySelectorAll('button') ?? []);
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Tab') { overlay.setActive(null); return; }
      const next = event.key === 'ArrowDown' ? (index + 1) % items.length : event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : -1;
      if (next >= 0) { event.preventDefault(); items[next]?.focus(); }
    }}>
      <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-interactive-hover focus:bg-interactive-hover" onClick={() => { close(); onViewProfile(); }}>{t('social:profile.viewFull')}</button>
      {onEditRoles && <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-interactive-hover focus:bg-interactive-hover" onClick={() => { close(); onEditRoles(); }}>{t('social:profile.editRoles')}</button>}
    </div>}
  </div>;
}

export function ProfileQuickComposer({ overlay, message, setMessage, sending, displayName, onSend }: { overlay: OverlayState; message: string; setMessage: (value: string) => void; sending: boolean; displayName: string; onSend: () => void }) {
  const { t } = useTranslation(['social', 'chat']);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const selection = useRef<[number, number]>([0, 0]);
  const { root, open, close, toggle } = useOverlay(overlay, 'emoji', () => trigger.current?.focus());
  const draft = useRef(message);
  draft.current = message;
  const rememberSelection = () => {
    if (input.current) selection.current = [input.current.selectionStart ?? message.length, input.current.selectionEnd ?? message.length];
  };
  const select = ({ native }: { native: string }, keepOpen?: boolean) => {
    const [start, end] = selection.current;
    const text = draft.current;
    const next = text.slice(0, start) + native + text.slice(end);
    if (next.length <= MAX_MESSAGE_LENGTH) {
      draft.current = next;
      selection.current = [start + native.length, start + native.length];
      setMessage(next);
    }
    if (!keepOpen) {
      close();
      input.current?.focus();
      requestAnimationFrame(() => input.current?.setSelectionRange(...selection.current));
    }
  };
  return <div ref={root} className="mt-3">
    <form className="profile-message flex items-center gap-1 rounded-lg bg-black/25 border border-white/[0.08] focus-within:border-white/20 transition-colors" onSubmit={event => { event.preventDefault(); if (!open && !composing.current) onSend(); }}>
      <input ref={input} value={message} onChange={event => setMessage(event.target.value)} maxLength={MAX_MESSAGE_LENGTH} readOnly={sending}
        onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
        onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || composing.current || event.nativeEvent.keyCode === 229 || open)) event.preventDefault(); }}
        onSelect={rememberSelection} onBlur={rememberSelection}
        placeholder={t('social:profile.messagePlaceholder', { name: displayName })} aria-label={t('social:profile.messagePlaceholder', { name: displayName })}
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-[13px] text-txt-primary placeholder:text-txt-tertiary outline-none select-text" />
      <button ref={trigger} type="button" disabled={sending} aria-label={t('chat:composer.emojiPicker')} aria-expanded={open} onClick={() => { if (!open) rememberSelection(); toggle(); }} className="flex h-9 w-8 shrink-0 items-center justify-center rounded-md text-txt-secondary hover:text-txt-primary hover:bg-white/[0.08] disabled:opacity-50">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5s.67 1.5 1.5 1.5zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z"/></svg>
      </button>
      <button type="submit" disabled={sending || open} aria-label={t('social:profile.sendMessage')} title={t('social:profile.sendMessage')} className="mr-1 flex h-9 w-8 shrink-0 items-center justify-center rounded-md text-txt-secondary hover:text-txt-primary hover:bg-white/[0.08] disabled:opacity-50">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.1 15 12 3.4 13.9z"/></svg>
      </button>
    </form>
    {open && <div className="mt-1 flex h-[300px] max-h-[calc(var(--app-dvh)*45)] min-h-0 overflow-hidden rounded-lg bg-surface-elevated border border-white/10" role="region" aria-label={t('chat:composer.emojiPicker')}><EmojiPicker mobile stickers={false} onEmojiSelect={select} /></div>}
  </div>;
}
