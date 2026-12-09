import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, expect, it, vi } from 'vitest';
import { scheduledEvent, syncScheduledEvent } from './season';
import { useAppearanceStore } from '../stores/appearanceStore';

const at = (m: number, d: number) => new Date(2027, m - 1, d, 12);

it.each([
  [12, 1, 'winter-lights'], [1, 20, 'winter-lights'], [1, 21, null], [3, 19, null],
  [3, 20, 'sakura-spring'], [4, 30, 'sakura-spring'], [5, 1, null], [11, 30, null],
  [6, 30, null], [7, 1, 'summer-neon'], [8, 31, 'summer-neon'], [9, 1, null],
  [10, 19, null], [10, 20, 'halloween'], [11, 3, 'halloween'], [11, 4, null],
])('schedules %i/%i as %s', (m, d, expected) => expect(scheduledEvent(at(m, d))).toBe(expected));

it('honours a preview override', () => expect(scheduledEvent(at(7, 1), 'sakura-spring')).toBe('sakura-spring'));

beforeEach(() => { delete document.documentElement.dataset.event; delete document.documentElement.dataset.eventPaused; });

it('ends a paused event when its dates pass and starts the next one paused', () => {
  useAppearanceStore.setState({ seasonal: false });
  const root = document.documentElement;
  root.dataset.eventPaused = 'winter-lights';
  syncScheduledEvent(root, at(2, 1));
  expect(root.dataset.eventPaused).toBeUndefined();
  syncScheduledEvent(root, at(3, 25));
  expect(root.dataset.eventPaused).toBe('sakura-spring');
  expect(root.dataset.event).toBeUndefined();
});

it('switches a shown event over', () => {
  useAppearanceStore.setState({ seasonal: true });
  const root = document.documentElement;
  root.dataset.event = 'winter-lights';
  syncScheduledEvent(root, at(3, 25));
  expect(root.dataset.event).toBe('sakura-spring');
});

it('public/season.js follows the same schedule on every day of the year', () => {
  const script = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../public/season.js'), 'utf8');
  const root = document.documentElement;
  localStorage.removeItem('backspace.eventPreview');
  vi.useFakeTimers();
  try {
    for (let day = 0; day < 366; day += 1) {
      const now = new Date(2028, 0, 1 + day, 12);
      vi.setSystemTime(now);
      new Function(script)();
      expect(root.getAttribute('data-event'), now.toDateString()).toBe(scheduledEvent(now));
    }
  } finally {
    vi.useRealTimers();
    root.removeAttribute('data-event');
  }
});
