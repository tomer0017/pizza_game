import type { CSSProperties } from 'react';
import { art } from '../lib/art.ts';

/** The plaque is artwork; the title stays accessible, editable UI text. */
export function Logo({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox="0 0 960 640" role="img" aria-label="Dough District">
      <image href={art.logo} width="960" height="640" />
      <g fill="#fff1d6" stroke="#533716" strokeWidth="5" paintOrder="stroke" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="900" fontSize="100" letterSpacing="1">
        <text x="480" y="310">DOUGH</text>
        <text x="480" y="412">DISTRICT</text>
      </g>
    </svg>
  );
}
