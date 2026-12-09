// packages/web/src/components/ui/__tests__/Mascot.test.tsx
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Mascot, MASCOT_VIEWBOX } from '../Mascot';
import { SHWIFT_GLYPH } from '../../brand/geometry';

describe('Mascot', () => {
  it('renders an SVG with aria-hidden and presentation role', () => {
    const { container } = render(<Mascot state="idle" />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('role')).toBe('presentation');
    const svg = wrapper.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws Shwik: the unchanged Electric Glyph as the body, in Shwift violet', () => {
    for (const state of ['idle', 'sleeping', 'excited', 'lonely'] as const) {
      const { container, unmount } = render(<Mascot state={state} />);
      const body = container.querySelector('[data-mascot="body"]');
      expect(body!.getAttribute('d')).toBe(SHWIFT_GLYPH);
      expect(body!.getAttribute('fill')).toBe('#8E5CFF');
      unmount();
    }
  });

  it('maps states to the approved expressions', () => {
    const expressions = (['idle', 'sleeping', 'excited', 'lonely'] as const).map((state) => {
      const { container, unmount } = render(<Mascot state={state} />);
      const value = (container.firstElementChild as HTMLElement).dataset.expression;
      unmount();
      return value;
    });
    expect(expressions).toEqual(['neutral', 'sleep', 'laugh', 'curious']);
  });

  it('uses one viewBox for every state', () => {
    for (const state of ['idle', 'sleeping'] as const) {
      const { container, unmount } = render(<Mascot state={state} />);
      expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe(MASCOT_VIEWBOX);
      unmount();
    }
  });

  it('renders closed-eye arcs (path elements) for sleeping state', () => {
    const { container } = render(<Mascot state="sleeping" />);
    const eyeWhites = container.querySelectorAll('[data-eye="white"]');
    expect(eyeWhites.length).toBe(0);
    const closedEyes = container.querySelectorAll('[data-eye="closed"]');
    expect(closedEyes.length).toBe(2);
  });

  it('renders open eyes (ellipses) for non-sleeping states', () => {
    const { container } = render(<Mascot state="idle" />);
    const eyeWhites = container.querySelectorAll('[data-eye="white"]');
    expect(eyeWhites.length).toBe(2);
  });

  it('renders a z-particle container for sleeping state', () => {
    const { container } = render(<Mascot state="sleeping" />);
    const zBox = container.querySelector('[data-mascot="z-container"]');
    expect(zBox).toBeTruthy();
  });

  it('does not render z-particle container for non-sleeping states', () => {
    const { container } = render(<Mascot state="idle" />);
    const zBox = container.querySelector('[data-mascot="z-container"]');
    expect(zBox).toBeFalsy();
  });

  it('renders a ground shadow', () => {
    const { container } = render(<Mascot state="idle" />);
    const shadow = container.querySelector('[data-mascot="shadow"]');
    expect(shadow).toBeTruthy();
  });

  it('applies custom className replacing default size', () => {
    const { container } = render(<Mascot state="idle" className="w-48 h-48" />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('w-48');
    expect(wrapper.className).toContain('h-48');
    // Custom className replaces default w-32 h-32 to avoid Tailwind conflicts
    expect(wrapper.className).not.toContain('w-32');
  });

  it('uses default w-32 h-32 when no className provided', () => {
    const { container } = render(<Mascot state="idle" />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('w-32');
    expect(wrapper.className).toContain('h-32');
  });

  it('renders the sleeping mouth ellipse', () => {
    const { container } = render(<Mascot state="sleeping" />);
    const mouth = container.querySelector('[data-mascot="mouth"]');
    expect(mouth).toBeTruthy();
    expect(mouth!.tagName.toLowerCase()).toBe('ellipse');
  });

  it('renders the upright mouth as a path for idle', () => {
    const { container } = render(<Mascot state="idle" />);
    const mouth = container.querySelector('[data-mascot="mouth"]');
    expect(mouth).toBeTruthy();
    expect(mouth!.tagName.toLowerCase()).toBe('path');
  });

  describe('Mascot animation lifecycle', () => {
    it('renders without crashing when element.animate is unavailable (jsdom)', () => {
      expect(() => render(<Mascot state="idle" />)).not.toThrow();
    });

    it('renders without crashing for each state', () => {
      for (const state of ['idle', 'sleeping', 'excited', 'lonely'] as const) {
        const { unmount } = render(<Mascot state={state} />);
        unmount();
      }
    });
  });
});
