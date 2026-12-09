import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';
import { isElectron } from '../../platform/platform';
import { hasDesktopBuild } from '../../platform/desktopDownload';
import { RELEASE_ID } from './WhatsNew';

const STORAGE_KEY = 'backspace.desktopPromo';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
/** Let the user settle in before asking. */
const SHOW_DELAY_MS = 20_000;

/** Stored value: 'done' after a download click, otherwise the time until which the card stays hidden. */
function hidden(now: number): boolean {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'done') return true;
    // The What's new card sits in the same corner; never stack the two.
    if (localStorage.getItem('backspace.seenRelease') !== RELEASE_ID) return true;
    return value !== null && Number(value) > now;
  } catch {
    return true;
  }
}

function remember(value: string): void {
  try { localStorage.setItem(STORAGE_KEY, value); } catch { /* storage blocked: the card comes back next session */ }
}

/** Tells browser users on Windows, macOS and Linux that a desktop app exists. */
export function DesktopPromo() {
  const { t } = useTranslation('common');
  const signedIn = useAuthStore(state => !!state.user);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!signedIn || isElectron() || !hasDesktopBuild(navigator)) return;
    // Re-checked on an interval so the card can follow a What's new card closed later in the session.
    const timer = window.setInterval(() => {
      if (hidden(Date.now())) return;
      setOpen(true);
      window.clearInterval(timer);
    }, SHOW_DELAY_MS);
    return () => window.clearInterval(timer);
  }, [signedIn]);

  if (!signedIn || !open) return null;
  const later = () => { remember(String(Date.now() + SNOOZE_MS)); setOpen(false); };
  const download = () => { remember('done'); setOpen(false); };

  return (
    <aside role="region" aria-labelledby="desktop-promo-title" onKeyDown={event => { if (event.key === 'Escape') later(); }}
      className="glass-modal fixed bottom-24 right-4 z-[60] w-[min(360px,calc(var(--app-vw)*100-2rem))] rounded-xl border border-white/10 p-4 shadow-2xl">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent-primary text-white flex items-center justify-center flex-shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6v2h3v2H7v-2h3v-2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v9h16V6H4z" />
          </svg>
        </div>
        <div className="min-w-0">
          <h2 id="desktop-promo-title" className="text-sm font-semibold text-txt-primary">{t('desktopPromo.title')}</h2>
          <p className="mt-1 text-[13px] text-txt-secondary">{t('desktopPromo.body')}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <a href="/download" target="_blank" rel="noopener" onClick={download}
          className="flex-1 rounded-lg bg-accent-primary px-3 py-2 text-center text-sm font-semibold text-white hover:bg-accent-primary/85">
          {t('desktopPromo.download')}
        </a>
        <button type="button" onClick={later}
          className="flex-1 rounded-lg bg-white/[0.06] px-3 py-2 text-sm font-medium text-txt-secondary hover:bg-white/[0.1] hover:text-txt-primary">
          {t('desktopPromo.later')}
        </button>
      </div>
    </aside>
  );
}
