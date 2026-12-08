import { useAppearanceStore } from '../stores/appearanceStore';
import { seasonalEvent } from '../platform/appearance';

/** True while the release-wide winter event runs and this device keeps its decorations on. */
export function useWinterEvent(): boolean {
  const seasonal = useAppearanceStore(state => state.seasonal);
  return seasonal && seasonalEvent() === 'winter-lights';
}

/** The event runs on this release, whether or not this device shows its decorations. */
export function winterEventAvailable(): boolean {
  return seasonalEvent() === 'winter-lights';
}

/** Any release event (Midnight Frost or Sakura Bloom) is scheduled right now. */
export function seasonalEventAvailable(): boolean {
  return seasonalEvent() !== undefined;
}
