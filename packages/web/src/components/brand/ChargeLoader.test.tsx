import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ChargeLoader } from './ChargeLoader';
import { getChargeState } from './chargeState';
import { chargeSvg } from './chargeSvg';
import { SHWIFT_GLYPH } from './geometry';

describe('getChargeState', () => {
  it('is indeterminate for missing and invalid progress', () => {
    for (const p of [undefined, null, NaN, Infinity, '0.4']) {
      expect(getChargeState(p).mode).toBe('loop');
      expect(getChargeState(p).percent).toBeUndefined();
    }
  });

  it('clamps real progress and only completes on ready', () => {
    expect(getChargeState(-1).percent).toBe(0);
    expect(getChargeState(0).level).toBe(230);
    expect(getChargeState(0.5).percent).toBe(50);
    expect(getChargeState(2).percent).toBe(98);
    expect(getChargeState(1, false).ready).toBe(false);
    expect(getChargeState(undefined, true)).toEqual({ mode: 'progress', level: -15, percent: 100, ready: true });
  });
});

describe('chargeSvg', () => {
  it('uses the master geometry and namespaces every reference', () => {
    const a = chargeSvg('swc-a');
    const b = chargeSvg('swc-b');
    expect(a).toContain(SHWIFT_GLYPH);
    expect(a).toContain('url(#swc-a-clip)');
    expect(b).not.toContain('swc-a-');
    expect(() => chargeSvg('"><script>')).toThrow(TypeError);
  });
});

describe('ChargeLoader', () => {
  it('loops as a status without a percent when progress is unknown', () => {
    const { container } = render(<ChargeLoader label="Loading Shwift" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.mode).toBe('loop');
    expect(root.getAttribute('role')).toBe('status');
    expect(root.getAttribute('aria-label')).toBe('Loading Shwift');
    expect(root.textContent).not.toMatch(/%/);
  });

  it('reports real progress as a progressbar and caps it below success', () => {
    const { container } = render(<ChargeLoader progress={0.99} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('role')).toBe('progressbar');
    expect(root.getAttribute('aria-valuenow')).toBe('98');
    expect(root.dataset.ready).toBe('false');
  });

  it('shows the full charge only when ready', () => {
    const { container } = render(<ChargeLoader progress={0.4} ready />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.ready).toBe('true');
    expect(root.getAttribute('aria-valuenow')).toBe('100');
  });

  it('gives two loaders on one page distinct SVG ids', () => {
    const { container } = render(<><ChargeLoader /><ChargeLoader /></>);
    const clips = Array.from(container.querySelectorAll('clipPath')).map((c) => c.id);
    expect(clips).toHaveLength(2);
    expect(new Set(clips).size).toBe(2);
  });
});
