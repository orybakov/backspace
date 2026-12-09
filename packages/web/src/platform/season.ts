import { useAppearanceStore } from '../stores/appearanceStore';

export type SeasonalEvent = 'winter-lights' | 'sakura-spring' | 'summer-neon' | 'halloween';
const EVENTS: readonly string[] = ['winter-lights', 'sakura-spring', 'summer-neon', 'halloween'];

/** Mirrors public/season.js, which applies the same schedule before first paint. */
export function scheduledEvent(now = new Date(), preview?: string | null): SeasonalEvent | null {
  if (preview && EVENTS.includes(preview)) return preview as SeasonalEvent;
  const month = now.getMonth() + 1, day = now.getDate();
  if (month === 12 || (month === 1 && day <= 20)) return 'winter-lights';
  if ((month === 3 && day >= 20) || month === 4) return 'sakura-spring';
  if (month === 7 || month === 8) return 'summer-neon';
  if ((month === 10 && day >= 20) || (month === 11 && day <= 3)) return 'halloween';
  return null;
}

/** Moves a long-running session (desktop, pinned tab) onto the event that is scheduled now. */
export function syncScheduledEvent(root = document.documentElement, now = new Date()) {
  let preview: string | null = null;
  try { preview = localStorage.getItem('backspace.eventPreview'); } catch { /* storage blocked */ }
  const event = scheduledEvent(now, preview);
  if ((root.dataset.event ?? root.dataset.eventPaused ?? null) === event) return;
  delete root.dataset.event;
  delete root.dataset.eventPaused;
  if (event) {
    if (useAppearanceStore.getState().seasonal) root.dataset.event = event;
    else root.dataset.eventPaused = event;
  }
}

export function startSeasonClock() {
  const tick = () => syncScheduledEvent();
  window.setInterval(tick, 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
}
