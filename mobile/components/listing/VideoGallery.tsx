import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { colors, radius } from '../../lib/theme';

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

type Props = { videos: { url?: string; thumbnail?: string }[] };

export function VideoGallery({ videos }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const urls = videos.map((v) => v?.url ?? '').filter(Boolean);
  if (urls.length === 0) return null;

  const play = (url: string) => {
    if (expoVideo) {
      setActive(url);
    } else {
      WebBrowser.openBrowserAsync(url);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Video{urls.length > 1 ? 's' : ''}</Text>
      {urls.map((url) => (
        <Pressable key={url} style={styles.thumb} onPress={() => play(url)}>
          <Ionicons name="play-circle" size={44} color="#fff" />
          <Text style={styles.thumbText}>Play video</Text>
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
    height: 120,
    borderRadius: radius.md,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  thumbText: { color: '#e2e8f0', fontSize: 13, fontWeight: '600', marginTop: 6 },
  playerWrap: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  player: { width: SCREEN_WIDTH, height: SCREEN_WIDTH * (9 / 16) },
  closeBtn: { position: 'absolute', top: 48, right: 20, padding: 8 },
});
