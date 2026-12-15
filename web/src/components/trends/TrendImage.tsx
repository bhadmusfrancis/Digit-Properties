'use client';

import { useState } from 'react';

function textPictureSvg(label: string): string {
  const safe = (label || 'Digit Properties').replace(/[<>&"']/g, ' ').trim() || 'Digit Properties';
  return (
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">` +
        `<defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">` +
        `<stop offset="0%" style="stop-color:#0f766e"/><stop offset="100%" style="stop-color:#134e4a"/>` +
        `</linearGradient></defs><rect width="1200" height="630" fill="url(#bg)"/>` +
        `<text x="600" y="320" text-anchor="middle" fill="white" font-family="system-ui, sans-serif" font-size="64" font-weight="700">${safe}</text>` +
        `<text x="600" y="560" text-anchor="middle" fill="rgba(255,255,255,0.8)" font-family="system-ui, sans-serif" font-size="24">Digit Properties</text>` +
        `</svg>`
    )
  );
}

type TrendImageProps = {
  src: string;
  alt?: string;
  fill?: boolean;
  className?: string;
  sizes?: string;
  priority?: boolean;
  objectFit?: 'cover' | 'contain';
  /** Text shown on the placeholder tile when the image is missing or fails. */
  fallbackLabel?: string;
};

export function TrendImage({ src, alt = '', fill, className = '', sizes, priority, objectFit = 'cover', fallbackLabel }: TrendImageProps) {
  const [url, setUrl] = useState(src);

  const handleError = () => setUrl(textPictureSvg(fallbackLabel ?? 'Digit Properties'));

  const style = fill ? { position: 'absolute' as const, inset: 0, width: '100%', height: '100%', objectFit } : undefined;

  return (
    <img
      src={url}
      alt={alt}
      className={className}
      style={style}
      sizes={sizes}
      loading={priority ? 'eager' : 'lazy'}
      onError={handleError}
      decoding="async"
    />
  );
}
