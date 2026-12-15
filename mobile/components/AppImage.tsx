import { useState } from 'react';
import { Image, type ImageProps, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { TextPicture } from './TextPicture';

/**
 * Unsplash's `auto=format` content-negotiates AVIF/WebP which older Fresco
 * builds can fail to decode — pin a JPEG rendition for the app.
 */
export function normalizeRemoteImageUrl(url?: string | null): string {
  const u = (url ?? '').trim();
  if (!u) return '';
  if (u.includes('images.unsplash.com')) {
    const stripped = u.replace(/([?&])auto=format&?/g, '$1').replace(/[?&]$/, '');
    return /[?&]fm=/.test(stripped)
      ? stripped
      : `${stripped}${stripped.includes('?') ? '&' : '?'}fm=jpg&q=80`;
  }
  return u;
}

type Props = Omit<ImageProps, 'source'> & {
  uri?: string | null;
  /** TextPicture label shown when the uri is empty or fails to load. */
  fallbackLabel?: string;
  style?: StyleProp<ImageStyle>;
};

/** Remote image with a TextPicture fallback (missing or failed loads). */
export function AppImage({ uri, fallbackLabel = 'Property', style, ...rest }: Props) {
  const [failed, setFailed] = useState(false);
  const src = normalizeRemoteImageUrl(uri);
  if (!src || failed) {
    return <TextPicture label={fallbackLabel} style={style} />;
  }
  return (
    <Image
      source={{ uri: src }}
      style={style}
      onError={() => setFailed(true)}
      {...rest}
    />
  );
}
