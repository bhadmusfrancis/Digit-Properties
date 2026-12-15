import { View, StyleSheet, Pressable, Modal, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';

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

/** Play a video inline when the native module exists, else in the in-app browser. */
export function playVideoExternally(url: string) {
  WebBrowser.openBrowserAsync(url);
}

export function hasInlineVideoPlayer(): boolean {
  return !!expoVideo;
}

function VideoPlayer({ url }: { url: string }) {
  const player = expoVideo!.useVideoPlayer(url, (p) => {
    p.play();
  });
  const VideoView = expoVideo!.VideoView;
  return <VideoView player={player} style={styles.player} nativeControls contentFit="contain" />;
}

type Props = { url: string | null; onClose: () => void };

/** Full-screen modal video player. Render always; hidden when `url` is null. */
export function VideoPlayerModal({ url, onClose }: Props) {
  if (!expoVideo) return null;
  return (
    <Modal visible={!!url} animationType="fade" onRequestClose={onClose}>
      <View style={styles.wrap}>
        {url ? <VideoPlayer url={url} /> : null}
        <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close video">
          <Ionicons name="close" size={24} color="#fff" />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  player: { width: SCREEN_WIDTH, height: SCREEN_WIDTH * (9 / 16) },
  closeBtn: { position: 'absolute', top: 48, right: 20, padding: 8 },
});
