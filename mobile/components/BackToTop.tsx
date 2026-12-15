import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, shadow } from '../lib/theme';

type Props = {
  visible: boolean;
  onPress: () => void;
  /** Bottom offset; keep clear of sticky bars/nav. */
  bottom?: number;
};

/** Floating back-to-top button — appears once the user has scrolled down. */
export function BackToTop({ visible, onPress, bottom = 96 }: Props) {
  if (!visible) return null;
  return (
    <Pressable
      style={[styles.btn, shadow.card, { bottom }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back to top"
    >
      <Ionicons name="arrow-up" size={20} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    position: 'absolute',
    right: 18,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
