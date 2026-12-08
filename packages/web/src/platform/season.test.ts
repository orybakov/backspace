import { beforeEach, expect, it } from 'vitest';
import { scheduledEvent, syncScheduledEvent } from './season';
import { useAppearanceStore } from '../stores/appearanceStore';

const at = (m: number, d: number) => new Date(2027, m - 1, d, 12);

it.each([
  [12, 1, 'winter-lights'], [1, 20, 'winter-lights'], [1, 21, null], [3, 19, null],
  [3, 20, 'sakura-spring'], [4, 30, 'sakura-spring'], [5, 1, null], [11, 30, null],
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
