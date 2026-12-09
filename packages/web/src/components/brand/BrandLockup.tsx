import { type JSX } from 'react';
import { SHWIFT_NAME } from './geometry';

/** Horizontal Shwift lockup for dark surfaces (assets/brand/shwift/logo/lockup-offwhite.svg). */
export function BrandLockup({ className = 'h-8' }: { className?: string }): JSX.Element {
  return <img src="/icons/shwift-lockup.svg" alt={SHWIFT_NAME} className={`w-auto ${className}`} />;
}
