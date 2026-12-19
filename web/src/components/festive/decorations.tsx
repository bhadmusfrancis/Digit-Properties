import type { CSSProperties } from 'react';
import { FESTIVE_ENABLED } from '@/lib/festive';

/** Inline snowflake glyph used in the festive bar, hero badge, and headings. */
export function SnowflakeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2v20M12 2 9.8 4.2M12 2l2.2 2.2M12 22l-2.2-2.2M12 22l2.2-2.2" />
      <path d="M3.34 7 20.66 17M3.34 7l.7 3.4M3.34 7l3.4-.7M20.66 17l-3.4.7M20.66 17l-.7-3.4" />
      <path d="M3.34 17 20.66 7M3.34 17l3.4.7M3.34 17l.7-3.4M20.66 7l-3.4-.7M20.66 7l-.7 3.4" />
    </svg>
  );
}

/** Little Santa hat that sits on the logo tile. */
export function SantaHat({ className }: { className?: string }) {
  if (!FESTIVE_ENABLED) return null;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M5 15.3C5.6 9.4 10.6 5.4 16.6 5.1c1-.1 2.1.4 2.7 1.3-2.1.6-3.5 3-3.9 8.9Z"
        fill="#dc2626"
      />
      <circle cx="19.4" cy="6.4" r="2.3" fill="#fff" />
      <rect x="3.4" y="14.6" width="13.4" height="4" rx="2" fill="#fff" />
    </svg>
  );
}

/** Twinkling stars scattered over the festive hero. Positions are deterministic. */
export function FestiveSparkles({ count = 26 }: { count?: number }) {
  if (!FESTIVE_ENABLED) return null;
  const stars = Array.from({ length: count }, (_, i) => {
    const r1 = Math.sin(i * 127.1) * 43758.5453;
    const r2 = Math.sin(i * 311.7) * 28001.8384;
    return {
      id: i,
      left: (r1 - Math.floor(r1)) * 100,
      top: (r2 - Math.floor(r2)) * 75,
      size: 1.5 + ((i * 7) % 4) * 0.8,
      delay: (i % 9) * 0.42,
      duration: 2.4 + (i % 5) * 0.55,
    };
  });
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {stars.map((s) => (
        <span
          key={s.id}
          className="festive-star"
          style={
            {
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              animationDelay: `${s.delay}s`,
              animationDuration: `${s.duration}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
