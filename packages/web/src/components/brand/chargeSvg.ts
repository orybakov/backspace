import { SHWIFT_GLYPH, SHWIK_HAND } from './geometry';

/**
 * Charge Up artwork. Only the fixed brand geometry and a validated DOM id
 * enter the markup, so it is safe to inject; `id` namespaces every SVG
 * reference so two loaders on one page never share a clip path or gradient.
 */
export function chargeSvg(id: string): string {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id)) throw new TypeError('Invalid SVG namespace');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 260" aria-hidden="true" focusable="false">
    <defs>
      <path id="${id}-glyph" d="${SHWIFT_GLYPH}"/>
      <clipPath id="${id}-clip"><use href="#${id}-glyph"/></clipPath>
      <linearGradient id="${id}-liquid" x1="0" y1="1" x2=".3" y2="0">
        <stop offset="0" stop-color="#6941DA"/><stop offset="1" stop-color="#A47BFF"/>
      </linearGradient>
    </defs>
    <ellipse cx="142" cy="227" rx="48" ry="4" fill="#8E5CFF" opacity=".16"/>
    <g transform="translate(0 12)">
      <g class="swc-alive">
        <use href="#${id}-glyph" fill="#14101C" stroke="#5C427E" style="stroke-width:2.5;"/>
        <g clip-path="url(#${id}-clip)">
          <g class="swc-liquid">
            <path class="swc-wave-back" d="M-300 0 Q-260 -17 -220 0 T-140 0 T-60 0 T20 0 T100 0 T180 0 T260 0 T340 0 T420 0 T500 0 V280 H-300Z" fill="#C4A8FF" opacity=".7"/>
            <path class="swc-wave" d="M-300 5 Q-260 20 -220 5 T-140 5 T-60 5 T20 5 T100 5 T180 5 T260 5 T340 5 T420 5 T500 5 V280 H-300Z" fill="url(#${id}-liquid)"/>
          </g>
        </g>
        <use href="#${id}-glyph" class="swc-full" fill="#8E5CFF"/>
        <g class="swc-face" fill="#15101D" stroke="#15101D" style="stroke-width:4.5;stroke-linecap:round;stroke-linejoin:round;">
          <ellipse cx="163" cy="58" rx="4.8" ry="7.5" stroke="none"/>
          <ellipse class="swc-eye" cx="189" cy="53" rx="4.8" ry="7.5" stroke="none"/>
          <path class="swc-wink" d="M197 45L184 54L198 59" fill="none"/>
          <path d="M170 69Q179 80 189 67" fill="none"/>
        </g>
        <g transform="translate(229 100)"><g class="swc-hand" fill="#F8F6EF" stroke="#21182C" style="stroke-width:1.5;stroke-linejoin:round;"><path d="${SHWIK_HAND}"/></g></g>
      </g>
    </g>
    <g class="swc-sparks" fill="#C3A7FF">
      <path d="M248 28Q250 38 260 40Q250 42 248 52Q246 42 236 40Q246 38 248 28Z"/>
      <path d="M50 108Q52 116 60 118Q52 120 50 128Q48 120 40 118Q48 116 50 108Z"/>
      <circle cx="247" cy="178" r="2.5"/><circle cx="68" cy="26" r="2"/>
    </g>
  </svg>`;
}
