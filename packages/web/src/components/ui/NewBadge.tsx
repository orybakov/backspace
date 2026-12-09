import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'backspace.seenFeatures';

function readSeen(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * A feature stays "new" on this device until its control is used once.
 * Returns whether to show the badge and a callback for the control's click.
 */
export function useNewFeature(id: string): [boolean, () => void] {
  const [isNew, setIsNew] = useState(() => !readSeen().includes(id));
  const markSeen = useCallback(() => {
    setIsNew(false);
    const seen = readSeen();
    if (seen.includes(id)) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...seen, id])); } catch { /* storage blocked: badge returns next session */ }
  }, [id]);
  return [isNew, markSeen];
}

/** "NEW" pill laid over a control; the parent must be positioned. */
export function NewBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation('common');
  return (
    <span aria-hidden="true"
      className={`pointer-events-none absolute z-10 rounded-full bg-accent-primary px-1 py-px text-[9px] font-bold uppercase leading-[12px] tracking-wide text-white shadow-[0_0_0_2px_rgb(var(--bg-base))] ${className}`}>
      {t('newBadge')}
    </span>
  );
}
