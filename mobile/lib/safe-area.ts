import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Safe-area insets with Android edge-to-edge fallbacks.
 * When system bars are edge-to-edge, insets can briefly (or on some devices)
 * report 0 — fall back so content clears the status bar and nav buttons.
 */
export function useAppSafeArea() {
  const insets = useSafeAreaInsets();
  const top =
    insets.top > 0
      ? insets.top
      : Platform.OS === 'android'
        ? StatusBar.currentHeight ?? 24
        : 0;
  const bottom =
    insets.bottom > 0
      ? insets.bottom
      : Platform.OS === 'android'
        ? 24
        : 0;
  return { top, bottom, left: insets.left, right: insets.right };
}
