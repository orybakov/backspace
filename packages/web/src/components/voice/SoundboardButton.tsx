import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDismissOnEscape } from '../../hooks/useDismissOnEscape';
import { NewBadge, useNewFeature } from '../ui/NewBadge';
import { SOUNDBOARD, SOUNDBOARD_COOLDOWN_MS, sendSoundboard, setSoundboardMuted, soundboardMuted, type BoardSound } from '../../utils/soundboard';

/**
 * Voice control: a small grid of built-in sounds everyone in the call hears.
 * People who may not speak still open it to turn other people's sounds off.
 */
export function SoundboardButton({ className, canPlay }: { className: string; canPlay: boolean }) {
  const { t } = useTranslation('voice');
  const [open, setOpen] = useState(false);
  const [cooling, setCooling] = useState(false);
  const [muted, setMuted] = useState(soundboardMuted);
  const [isNew, markSeen] = useNewFeature('soundboard');
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; window.clearTimeout(timerRef.current); };
  }, []);

  useDismissOnEscape(open, () => {
    setOpen(false);
    triggerRef.current?.focus();
  });

  async function play(sound: BoardSound) {
    if (cooling || !canPlay) return;
    if (await sendSoundboard(sound) && mountedRef.current) {
      setCooling(true);
      timerRef.current = window.setTimeout(() => setCooling(false), SOUNDBOARD_COOLDOWN_MS);
    }
  }

  return (
    <div ref={wrapRef} className="relative"
      onBlur={event => { if (!wrapRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
      <button ref={triggerRef} type="button" className={className}
        aria-haspopup="dialog" aria-expanded={open} title={t('soundboard.title')}
        onClick={() => { markSeen(); setOpen(value => !value); }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      </button>
      {isNew && <NewBadge className="-top-1.5 left-1/2 -translate-x-1/2" />}
      {open && (
        <div role="dialog" aria-label={t('soundboard.title')}
          className="soundboard glass-modal absolute bottom-[calc(100%+12px)] left-1/2 -translate-x-1/2 w-[248px] rounded-xl border border-white/10 p-3 shadow-2xl">
          {!canPlay && <p className="mb-2 text-xs text-txt-secondary">{t('soundboard.noPermission')}</p>}
          <div className="grid grid-cols-2 gap-1.5">
            {SOUNDBOARD.map(sound => (
              <button key={sound} type="button" disabled={cooling || !canPlay} onClick={() => void play(sound)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[13px] text-txt-primary hover:bg-white/[0.09] disabled:opacity-50">
                {t(`soundboard.sounds.${sound}`)}
              </button>
            ))}
          </div>
          <label className="mt-2.5 flex items-center gap-2 text-xs text-txt-secondary cursor-pointer">
            <input type="checkbox" checked={muted} className="accent-accent-primary"
              onChange={event => { setMuted(event.target.checked); setSoundboardMuted(event.target.checked); }} />
            {t('soundboard.mute')}
          </label>
        </div>
      )}
    </div>
  );
}
