import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { FESTIVE_ENABLED } from '../../lib/festive';

type FlakeSpec = {
  left: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  sway: number;
};

/** App-wide gentle snowfall overlay. Disabled for reduced-motion users. */
export function Snowfall({ density = 26 }: { density?: number }) {
  const { width, height } = useWindowDimensions();
  const [allowed, setAllowed] = useState(false);

  const flakes = useMemo<FlakeSpec[]>(
    () =>
      Array.from({ length: density }, () => ({
        left: Math.random(),
        size: 3 + Math.random() * 5,
        duration: 9000 + Math.random() * 11000,
        delay: Math.random() * 12000,
        opacity: 0.35 + Math.random() * 0.6,
        sway: (Math.random() - 0.5) * 80,
      })),
    [density]
  );

  const progress = useRef<Animated.Value[]>([]);
  if (progress.current.length !== flakes.length) {
    progress.current = flakes.map(() => new Animated.Value(0));
  }

  useEffect(() => {
    if (!FESTIVE_ENABLED) return;
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (mounted) setAllowed(!reduce);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!allowed) return;
    const anims = progress.current.map((v, i) =>
      Animated.loop(
        Animated.timing(v, {
          toValue: 1,
          duration: flakes[i].duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        { resetBeforeIteration: true }
      )
    );
    const timers = anims.map((a, i) => setTimeout(() => a.start(), flakes[i].delay));
    return () => {
      timers.forEach(clearTimeout);
      anims.forEach((a) => a.stop());
      progress.current.forEach((v) => v.setValue(0));
    };
  }, [allowed, flakes]);

  if (!FESTIVE_ENABLED || !allowed) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.layer]}>
      {flakes.map((f, i) => {
        const v = progress.current[i];
        const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [-24, height + 24] });
        const translateX = v.interpolate({
          inputRange: [0, 0.33, 0.66, 1],
          outputRange: [0, f.sway, -f.sway * 0.6, 0],
        });
        return (
          <Animated.View
            key={i}
            style={[
              styles.flake,
              {
                left: f.left * width,
                width: f.size,
                height: f.size,
                borderRadius: f.size / 2,
                opacity: f.opacity,
                transform: [{ translateX }, { translateY }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { zIndex: 999, elevation: 999 },
  flake: {
    position: 'absolute',
    top: 0,
    backgroundColor: '#fff',
  },
});
