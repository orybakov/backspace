import { useId, useMemo, type CSSProperties, type JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { SHWIFT_NAME } from './geometry';
import { chargeSvg } from './chargeSvg';
import { getChargeState } from './chargeState';
import './chargeLoader.css';

export interface ChargeLoaderProps {
  /** Real initialization progress as a fraction 0..1. Omit when unknown: the loader loops. */
  progress?: number;
  /** True only after initialization actually succeeded. */
  ready?: boolean;
  paused?: boolean;
  label?: string;
  className?: string;
  showWordmark?: boolean;
}

/**
 * Shwift "Charge Up" loader (Brand Kit v0.1). Purely visual: it runs no
 * timers or requests. The parent owns the lifecycle, errors, retries and
 * routing, and unmounts it when initialization ends.
 */
export function ChargeLoader({
  progress,
  ready = false,
  paused = false,
  label = SHWIFT_NAME,
  className = '',
  showWordmark = true,
}: ChargeLoaderProps): JSX.Element {
  const { t } = useTranslation('common');
  const rawId = useId();
  const id = 'swc-' + rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const svg = useMemo(() => chargeSvg(id), [id]);
  const state = getChargeState(progress, ready);
  const accessible = state.mode === 'progress'
    ? { role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': state.percent }
    : { role: 'status', 'aria-label': label };

  return (
    <div
      className={['swc', className].filter(Boolean).join(' ')}
      data-mode={state.mode}
      data-ready={String(state.ready)}
      data-paused={String(paused)}
      style={{ '--swc-level': `${state.level}px` } as CSSProperties}
      {...accessible}
    >
      {/* Fixed local geometry and a sanitised useId() only; no external input reaches the markup. */}
      <div className="swc-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      {showWordmark && <div className="swc-name" aria-hidden="true">{SHWIFT_NAME}</div>}
      <div className="swc-status" aria-hidden="true">
        {state.ready ? t('app.charged') : state.mode === 'progress' ? `${state.percent}%` : t('app.charging')}
      </div>
    </div>
  );
}

export default ChargeLoader;
