import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';
import { Modal } from './Modal';

/** Bump with each user-facing release; every signed-in device shows the dialog once per id. */
export const RELEASE_ID = '2026-12-12-space-tags';
const ITEMS = ['softerSounds', 'plainJoin', 'nameEverywhere', 'spaceTags'] as const;
const STORAGE_KEY = 'backspace.seenRelease';

function seen(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === RELEASE_ID; } catch { return true; }
}

export function WhatsNew() {
  const { t } = useTranslation('common');
  const signedIn = useAuthStore(state => !!state.user);
  const [open, setOpen] = useState(() => !seen());
  const close = () => {
    try { localStorage.setItem(STORAGE_KEY, RELEASE_ID); } catch { /* storage blocked: shown again next time */ }
    setOpen(false);
  };
  return (
    <Modal isOpen={signedIn && open} onClose={close} title={t('whatsNew.title')} maxWidth="max-w-md">
      <ul className="space-y-2 text-sm text-txt-secondary list-disc pl-5">
        {ITEMS.map(item => <li key={item}>{t(`whatsNew.items.${item}`)}</li>)}
      </ul>
      <button type="button" onClick={close} autoFocus
        className="mt-4 w-full rounded-lg bg-accent-primary px-3 py-2 text-sm font-semibold text-white hover:bg-accent-primary/85">
        {t('whatsNew.ok')}
      </button>
    </Modal>
  );
}
