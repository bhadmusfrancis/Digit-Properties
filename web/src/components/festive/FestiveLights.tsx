import type { CSSProperties } from 'react';
import { FESTIVE_ENABLED } from '@/lib/festive';

const BULB_COLORS = ['#ff5a5a', '#ffd166', '#4ade80', '#7dd3fc', '#f9a8d4'];

/** String of glowing Christmas bulbs hung along a wire. */
export function FestiveLights({ bulbs = 40, className }: { bulbs?: number; className?: string }) {
  if (!FESTIVE_ENABLED) return null;
  return (
    <div aria-hidden className={`festive-lights ${className ?? ''}`}>
      <ul className="festive-light-string">
        {Array.from({ length: bulbs }, (_, i) => (
          <li
            key={i}
            className="festive-bulb"
            style={
              {
                '--bulb': BULB_COLORS[i % BULB_COLORS.length],
                animationDelay: `${(i % 9) * 0.21}s`,
              } as CSSProperties
            }
          />
        ))}
      </ul>
    </div>
  );
}
