import { useEffect } from 'react';

interface SwipeGestureOptions {
  onSwipeRight?: () => void;
  edgeThreshold?: number;   // px from left edge to start detection (default: 20)
  swipeThreshold?: number;  // px of horizontal movement to trigger (default: 50)
  enabled?: boolean;
}

export function useSwipeGesture({
  onSwipeRight,
  edgeThreshold = 20,
  swipeThreshold = 50,
  enabled = true,
}: SwipeGestureOptions) {
  useEffect(() => {
    if (!enabled) return;

    let start: { id: number; x: number; y: number } | null = null;
    let swiping = false;

    const reset = () => {
      start = null;
      swiping = false;
    };

    const handleTouchStart = (event: TouchEvent) => {
      reset();
      const touch = event.touches[0];
      if (event.touches.length === 1 && touch && touch.clientX <= edgeThreshold) {
        start = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
      }
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch?.identifier !== start.id) {
        reset();
        return;
      }
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!swiping && Math.abs(dy) > Math.abs(dx)) {
        reset();
        return;
      }
      if (dx > swipeThreshold) {
        swiping = true;
        event.preventDefault();
      }
    };

    const handleTouchEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const completed = swiping && event.touches.length === 0 && start && touch
        && touch.identifier === start.id && touch.clientX - start.x > swipeThreshold;
      reset();
      if (completed) onSwipeRight?.();
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd);
    document.addEventListener('touchcancel', reset);

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', reset);
    };
  }, [enabled, edgeThreshold, swipeThreshold, onSwipeRight]);
}
