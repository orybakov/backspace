export interface ChargeState {
  mode: 'loop' | 'progress';
  /** translateY of the liquid in SVG units: 230 is empty, -15 is full. */
  level: number;
  percent: number | undefined;
  ready: boolean;
}

/**
 * Maps real initialization progress to the loader state. A missing or
 * non-finite progress is indeterminate (the 4 s visual loop), never a
 * simulated percent. Real progress is capped at 98% until `ready`, so only
 * an actual success shows a full charge.
 */
export function getChargeState(progress: unknown, ready = false): ChargeState {
  if (ready) return { mode: 'progress', level: -15, percent: 100, ready: true };
  if (typeof progress !== 'number' || !Number.isFinite(progress)) {
    return { mode: 'loop', level: 230, percent: undefined, ready: false };
  }
  const fraction = Math.min(0.98, Math.max(0, progress));
  return { mode: 'progress', level: 230 - 245 * fraction, percent: Math.floor(fraction * 100), ready: false };
}
