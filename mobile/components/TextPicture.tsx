import { View, Text, StyleSheet, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/**
 * Text-based placeholder tile — the native equivalent of the web's
 * /images/default-listing/*.svg placeholders (teal panel, type label, brand).
 * Render when a listing/ad/trend has no media or the remote image fails.
 */
export function TextPicture({ label, style }: { label: string; style?: StyleProp<ViewStyle | ImageStyle> }) {
  return (
    <View style={[styles.tile, style]}>
      <View style={styles.art} pointerEvents="none">
        <Ionicons name="home-outline" size={54} color="rgba(255,255,255,0.18)" />
      </View>
      <Text style={styles.label} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
        {label || 'Property'}
      </Text>
      <Text style={styles.brand}>Digit Properties</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    backgroundColor: '#0f766e',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  art: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  label: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.4,
    textAlign: 'center',
    paddingHorizontal: 18,
    textShadowColor: 'rgba(0,0,0,0.15)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  brand: {
    position: 'absolute',
    bottom: 10,
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.6,
  },
});
