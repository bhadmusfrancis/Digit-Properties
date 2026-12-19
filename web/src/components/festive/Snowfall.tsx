'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { FESTIVE_ENABLED } from '@/lib/festive';

type Flake = {
  id: number;
  left: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  sway: number;
};

/** Site-wide gentle snowfall overlay. Disabled for reduced-motion users. */
export function Snowfall({ density = 60 }: { density?: number }) {
  const [flakes, setFlakes] = useState<Flake[]>([]);

  useEffect(() => {
    if (!FESTIVE_ENABLED) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setFlakes(
      Array.from({ length: density }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 2 + Math.random() * 5,
        duration: 9 + Math.random() * 11,
        delay: -Math.random() * 20,
        opacity: 0.35 + Math.random() * 0.6,
        sway: (Math.random() - 0.5) * 90,
      })),
    );
  }, [density]);

  if (!FESTIVE_ENABLED || flakes.length === 0) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {flakes.map((f) => (
        <span
          key={f.id}
          className="festive-snowflake"
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              '--snow-sway': `${f.sway}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
