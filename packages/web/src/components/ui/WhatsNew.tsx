import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';

/** Bump with each user-facing release; every signed-in device shows the card once per id. */
export const RELEASE_ID = '2026-12-08';
const ITEMS = ['avatars', 'banners', 'badges', 'sounds', 'voice', 'animated', 'spring'] as const;
const STORAGE_KEY = 'backspace.seenRelease';

function seen(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === RELEASE_ID; } catch { return true; }
}

export function WhatsNew() {
  const { t } = useTranslation('common');
  const signedIn = useAuthStore(state => !!state.user);
  const [open, setOpen] = useState(() => !seen());
  if (!signedIn || !open) return null;
  const close = () => {
    try { localStorage.setItem(STORAGE_KEY, RELEASE_ID); } catch { /* storage blocked: shown again next time */ }
    setOpen(false);
  };
  return (
    <aside role="region" aria-labelledby="whats-new-title" onKeyDown={event => { if (event.key === 'Escape') close(); }}
      className="whats-new glass-modal fixed bottom-4 right-4 z-[60] w-[min(360px,calc(var(--app-vw)*100-2rem))] rounded-xl border border-white/10 p-4 shadow-2xl">
      <h2 id="whats-new-title" className="text-sm font-semibold text-txt-primary">{t('whatsNew.title')}</h2>
      <ul className="mt-2 space-y-1.5 text-[13px] text-txt-secondary list-disc pl-4">
        {ITEMS.map(item => <li key={item}>{t(`whatsNew.items.${item}`)}</li>)}
      </ul>
      <button type="button" onClick={close}
        className="mt-3 w-full rounded-lg bg-accent-primary px-3 py-2 text-sm font-semibold text-white hover:bg-accent-primary/85">
        {t('whatsNew.ok')}
      </button>
    </aside>
  );
}
