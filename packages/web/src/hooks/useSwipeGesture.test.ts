import { fireEvent, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSwipeGesture } from './useSwipeGesture';

const touch = (clientX: number, clientY: number, identifier = 1) => ({ clientX, clientY, identifier });
const start = touch(8, 100);
const end = touch(78, 105);
const finishSwipe = () => fireEvent.touchEnd(document, { touches: [], changedTouches: [end] });
const beginSwipe = () => {
  fireEvent.touchStart(document, { touches: [start] });
  return fireEvent.touchMove(document, { touches: [end] });
};

describe('useSwipeGesture', () => {
  it('prevents scrolling after a horizontal edge swipe and fires back on release only', () => {
    const onSwipeRight = vi.fn();
    renderHook(() => useSwipeGesture({ onSwipeRight }));
    expect(beginSwipe()).toBe(false); // The move event was prevented.
    expect(onSwipeRight).not.toHaveBeenCalled();
    finishSwipe();
    finishSwipe();
    expect(onSwipeRight).toHaveBeenCalledTimes(1);
  });

  it('does not navigate when the finger returns to the edge before release', () => {
    const onSwipeRight = vi.fn();
    renderHook(() => useSwipeGesture({ onSwipeRight }));
    beginSwipe();
    const returned = touch(18, 105);
    fireEvent.touchMove(document, { touches: [returned] });
    fireEvent.touchEnd(document, { touches: [], changedTouches: [returned] });
    expect(onSwipeRight).not.toHaveBeenCalled();
  });

  it('does not navigate on touchcancel, even after crossing the threshold', () => {
    const onSwipeRight = vi.fn();
    renderHook(() => useSwipeGesture({ onSwipeRight }));
    beginSwipe();
    fireEvent.touchCancel(document, { touches: [], changedTouches: [end] });
    finishSwipe();
    expect(onSwipeRight).not.toHaveBeenCalled();
    beginSwipe();
    finishSwipe();
    expect(onSwipeRight).toHaveBeenCalledTimes(1);
  });

  it('abandons the gesture if another finger joins and does not resume when it lifts', () => {
    const onSwipeRight = vi.fn();
    renderHook(() => useSwipeGesture({ onSwipeRight }));
    beginSwipe();
    const second = touch(12, 150, 2);
    fireEvent.touchStart(document, { touches: [end, second] });
    fireEvent.touchEnd(document, { touches: [end], changedTouches: [second] });
    expect(fireEvent.touchMove(document, { touches: [end] })).toBe(true);
    finishSwipe();
    expect(onSwipeRight).not.toHaveBeenCalled();
  });

  it('ignores a two-finger start, a vertical drag and a start outside the edge', () => {
    const onSwipeRight = vi.fn();
    renderHook(() => useSwipeGesture({ onSwipeRight }));
    for (const touches of [[start, touch(12, 150, 2)], [start], [touch(29, 100)]]) {
      fireEvent.touchStart(document, { touches });
      if (touches.length === 1 && touches[0] === start) {
        expect(fireEvent.touchMove(document, { touches: [touch(9, 125)] })).toBe(true);
      }
      expect(fireEvent.touchMove(document, { touches: [touch(105, 105)] })).toBe(true);
      finishSwipe();
    }
    expect(onSwipeRight).not.toHaveBeenCalled();
  });
});
