import { useCallback, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'backspace.seenFeatures';

/** Every control of this fork that carries the "NEW" pill until first use. */
export type NewFeature =
  | 'desktop-download'
  | 'soundboard'
  | 'settings-collectibles'
  | 'settings-account'
  | 'settings-appearance'
  | 'avatar-presets';

/** Settings tabs that hold new features; the settings gear shows a dot while any is unseen. */
export const SETTINGS_FEATURES: readonly NewFeature[] = ['settings-collectibles', 'settings-account', 'settings-appearance'];

const listeners = new Set<() => void>();
let cache: readonly string[] | null = null;

function readSeen(): readonly string[] {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    cache = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    cache = [];
  }
  return cache;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    cache = null;
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage); };
}

export function markFeatureSeen(id: NewFeature): void {
  const seen = readSeen();
  if (seen.includes(id)) return;
  cache = [...seen, id];
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cache)); } catch { /* storage blocked: the pill returns next session */ }
  listeners.forEach(listener => listener());
}

/** Test hook: forget the in-memory copy so the next read comes from storage. */
export function resetSeenFeaturesCache(): void {
  cache = null;
}

/** True while any of the features is still unseen on this device. */
export function useAnyNewFeature(ids: readonly NewFeature[]): boolean {
  const seen = useSyncExternalStore(subscribe, readSeen);
  return ids.some(id => !seen.includes(id));
}

/**
 * A feature stays "new" on this device until its control is used once.
 * Returns whether to show the pill and a callback for the control's click.
 */
export function useNewFeature(id: NewFeature): [boolean, () => void] {
  const isNew = useAnyNewFeature([id]);
  const markSeen = useCallback(() => markFeatureSeen(id), [id]);
  return [isNew, markSeen];
}

/** "NEW" pill. Absolute by default (the parent must be positioned); `inline` sits in text flow. */
export function NewBadge({ className = '', inline = false }: { className?: string; inline?: boolean }) {
  const { t } = useTranslation('common');
  return (
    <span aria-hidden="true"
      className={`pointer-events-none rounded-full bg-accent-primary px-1 py-px text-[9px] font-bold uppercase leading-[12px] tracking-wide text-white ${inline ? 'inline-block align-middle' : 'absolute z-10 shadow-[0_0_0_2px_rgb(var(--bg-base))]'} ${className}`}>
      {t('newBadge')}
    </span>
  );
}

/** Small dot for a control that leads to unseen features (the settings gear). */
export function NewDot({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`pointer-events-none absolute w-2 h-2 rounded-full bg-accent-primary ${className}`} />;
}

/** Settings tabs that hold this fork's new features; opening the tab clears its pill. */
export const TAB_FEATURES: Partial<Record<string, NewFeature>> = {
  collectibles: 'settings-collectibles',
  account: 'settings-account',
  appearance: 'settings-appearance',
};

export function TabNewBadge({ tab }: { tab: string }) {
  const feature = TAB_FEATURES[tab];
  const isNew = useAnyNewFeature(feature ? [feature] : []);
  return isNew ? <NewBadge inline className="ml-1.5" /> : null;
}
