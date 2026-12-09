import { useRef } from 'react';
import { useMascotAnimation } from '../../hooks/useMascotAnimation';
import { SHWIFT_GLYPH, SHWIFT_COLORS } from '../brand/geometry';

/**
 * Shwik, the Shwift mascot (Brand Kit v0.1, assets/brand/shwift/mascot). The
 * body is always the unchanged Electric Glyph; states only change the face.
 * State to expression: idle = neutral, sleeping = sleep, excited = laugh,
 * lonely = curious. The data-* hooks drive useMascotAnimation (float, blink,
 * shadow pulse, sleeping z's).
 */
export const MASCOT_EXPRESSIONS = {
  idle: 'neutral',
  sleeping: 'sleep',
  excited: 'laugh',
  lonely: 'curious',
} as const;

export type MascotState = keyof typeof MASCOT_EXPRESSIONS;

interface MascotProps {
  state: MascotState;
  className?: string;
}

const INK = SHWIFT_COLORS.charcoal;
const STROKE = { fill: 'none', stroke: INK, strokeWidth: 4.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
export const MASCOT_VIEWBOX = '36 0 210 230';

function OpenEyes() {
  // Shwik's eyes are solid ellipses, drawn as the "pupil" so the animation
  // hook's blink and look-around move them; the "white" twins stay invisible.
  return (
    <>
      <ellipse data-eye="white" data-side="left" cx="163" cy="58" rx="4.8" ry="7.5" fill="none" />
      <ellipse data-eye="pupil" data-side="left" cx="163" cy="58" rx="4.8" ry="7.5" fill={INK} />
      <ellipse data-eye="white" data-side="right" cx="189" cy="53" rx="4.8" ry="7.5" fill="none" />
      <ellipse data-eye="pupil" data-side="right" cx="189" cy="53" rx="4.8" ry="7.5" fill={INK} />
    </>
  );
}

function Face({ state }: { state: MascotState }) {
  switch (state) {
    case 'idle':
      return (
        <>
          <OpenEyes />
          <path data-mascot="mouth" d="M170 69Q179 80 189 67" {...STROKE} />
        </>
      );
    case 'lonely':
      return (
        <>
          <OpenEyes />
          <circle data-mascot="mouth" cx="178" cy="70" r="3" fill={INK} />
        </>
      );
    case 'excited':
      return (
        <>
          <path data-eye="closed" data-side="left" d="M154 58Q163 46 171 56" {...STROKE} />
          <path data-eye="closed" data-side="right" d="M180 53Q189 42 197 51" {...STROKE} />
          <path data-mascot="mouth" fill={INK} d="M167 66Q178 83 190 63Z" />
        </>
      );
    case 'sleeping':
      return (
        <>
          <path data-eye="closed" data-side="left" d="M155 55Q163 65 171 55" {...STROKE} />
          <path data-eye="closed" data-side="right" d="M181 50Q189 60 197 50" {...STROKE} />
          <ellipse data-mascot="mouth" cx="178" cy="70" rx="4" ry="4.8" fill={INK} />
        </>
      );
  }
}

export function Mascot({ state, className }: MascotProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useMascotAnimation(svgRef, containerRef, state);

  return (
    <div
      ref={containerRef}
      role="presentation"
      data-expression={MASCOT_EXPRESSIONS[state]}
      className={`relative ${className ?? 'w-32 h-32'}`}
    >
      <svg ref={svgRef} viewBox={MASCOT_VIEWBOX} aria-hidden="true" width="100%" height="100%">
        <ellipse data-mascot="shadow" cx="141" cy="222" rx="32" ry="5" fill={SHWIFT_COLORS.violet} opacity="0.13" />
        <path data-mascot="body" fill={SHWIFT_COLORS.violet} d={SHWIFT_GLYPH} />
        <Face state={state} />
      </svg>
      {state === 'sleeping' && (
        <div
          data-mascot="z-container"
          style={{
            position: 'absolute',
            top: '-15px',
            right: '8px',
            width: '50px',
            height: '90px',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
