import { useEffect, useState } from 'react';
import { useAppearanceStore } from '../stores/appearanceStore';

/** OS reduced motion takes priority; update/cancel WAAPI effects live. */
export function useMotionPreference(): boolean {
  const animations = useAppearanceStore(state => state.animations);
  const [systemReduced, setSystemReduced] = useState(() =>
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    const onChange = (event: MediaQueryListEvent) => setSystemReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return !animations || systemReduced;
}
