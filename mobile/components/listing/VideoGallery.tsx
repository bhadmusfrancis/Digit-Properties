import { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../../lib/theme';
import { getListingVideoThumbnail, type ListingVideoRef } from '../../lib/listing-media';
import { AppImage } from '../AppImage';
import { VideoPlayerModal, hasInlineVideoPlayer, playVideoExternally } from './VideoPlayerModal';

type Props = { videos: ListingVideoRef[] };

export function VideoGallery({ videos }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const items = videos
    .map((v) => ({ url: v?.url ?? '', poster: getListingVideoThumbnail(v) }))
    .filter((v) => v.url);
  if (items.length === 0) return null;

  const play = (url: string) => {
    if (hasInlineVideoPlayer()) setActive(url);
    else playVideoExternally(url);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Video{items.length > 1 ? 's' : ''}</Text>
      {items.map(({ url, poster }) => (
        <Pressable key={url} style={styles.thumb} onPress={() => play(url)}>
          {poster ? <AppImage uri={poster} style={StyleSheet.absoluteFill} resizeMode="cover" fallbackLabel="Property video" /> : null}
          <View style={styles.thumbScrim}>
            <Ionicons name="play-circle" size={44} color="#fff" />
            <Text style={styles.thumbText}>Play video</Text>
          </View>
        </Pressable>
      ))}
      <VideoPlayerModal url={active} onClose={() => setActive(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
  },
  section: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 10 },
  thumb: {
    height: 160,
    borderRadius: radius.md,
    backgroundColor: '#0f172a',
    marginBottom: 8,
    overflow: 'hidden',
  },
  thumbScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbText: { color: '#e2e8f0', fontSize: 13, fontWeight: '600', marginTop: 6 },
});
