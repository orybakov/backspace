import { type JSX } from 'react';
import { SHWIFT_GLYPH } from './geometry';

/**
 * The Shwift Electric Glyph as an inline icon that takes the text colour, in
 * the 24px box the other navigation icons use. The 170x200 artwork is centred
 * in a square view box so it sits like the square icons beside it.
 * Decorative: the label next to it names the destination.
 */
export function BrandMark(props: { size?: number; className?: string }): JSX.Element {
  const { size = 24, className } = props;
  return (
    <svg
      width={size}
      height={size}
      viewBox="31 1 220 220"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d={SHWIFT_GLYPH} />
    </svg>
  );
}
