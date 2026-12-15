import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, Dimensions, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { colors, radius } from '../../lib/theme';
import { getListingVideoThumbnail, type ListingVideoRef } from '../../lib/listing-media';

// expo-video is a native module: builds published before it was added won't
// have the binding, so fall back to the in-app browser for those.
let expoVideo: typeof import('expo-video') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  expoVideo = require('expo-video');
} catch {
  expoVideo = null;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');

function VideoPlayer({ url, onClose }: { url: string; onClose: () => void }) {
  const player = expoVideo!.useVideoPlayer(url, (p) => {
    p.play();
  });
  const VideoView = expoVideo!.VideoView;
  return (
    <View style={styles.playerWrap}>
      <VideoView player={player} style={styles.player} nativeControls contentFit="contain" />
      <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close video">
        <Ionicons name="close" size={24} color="#fff" />
      </Pressable>
    </View>
  );
}

type Props = { videos: ListingVideoRef[] };

export function VideoGallery({ videos }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const items = videos
    .map((v) => ({ url: v?.url ?? '', poster: getListingVideoThumbnail(v) }))
    .filter((v) => v.url);
  if (items.length === 0) return null;

  const play = (url: string) => {
    if (expoVideo) {
      setActive(url);
    } else {
      WebBrowser.openBrowserAsync(url);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Video{items.length > 1 ? 's' : ''}</Text>
      {items.map(({ url, poster }) => (
        <Pressable key={url} style={styles.thumb} onPress={() => play(url)}>
          {poster ? <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
          <View style={styles.thumbScrim}>
            <Ionicons name="play-circle" size={44} color="#fff" />
            <Text style={styles.thumbText}>Play video</Text>
          </View>
        </Pressable>
      ))}
      {expoVideo ? (
        <Modal visible={!!active} animationType="fade" onRequestClose={() => setActive(null)}>
          {active ? <VideoPlayer url={active} onClose={() => setActive(null)} /> : null}
        </Modal>
      ) : null}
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
  playerWrap: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  player: { width: SCREEN_WIDTH, height: SCREEN_WIDTH * (9 / 16) },
  closeBtn: { position: 'absolute', top: 48, right: 20, padding: 8 },
});
