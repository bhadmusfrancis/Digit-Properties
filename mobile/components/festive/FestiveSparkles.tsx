import { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { FESTIVE_ENABLED } from '../../lib/festive';

/** Twinkling star dots for the festive hero. Positions are deterministic. */
export function FestiveSparkles({ count = 16 }: { count?: number }) {
  const pulses = useRef<Animated.Value[]>([]);

  const stars = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const r1 = Math.sin(i * 127.1) * 43758.5453;
        const r2 = Math.sin(i * 311.7) * 28001.8384;
        return {
          id: i,
          left: r1 - Math.floor(r1),
          top: (r2 - Math.floor(r2)) * 0.75,
          size: 2 + ((i * 7) % 4),
        };
      }),
    [count]
  );

  if (pulses.current.length !== stars.length) {
    pulses.current = stars.map(() => new Animated.Value(0.2));
  }

  useEffect(() => {
    if (!FESTIVE_ENABLED) return;
    const anims = pulses.current.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: 1100 + (i % 4) * 300, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.15, duration: 1100 + (i % 4) * 300, useNativeDriver: true }),
        ])
      )
    );
    const timers = anims.map((a, i) => setTimeout(() => a.start(), (i % 9) * 380));
    return () => {
      timers.forEach(clearTimeout);
      anims.forEach((a) => a.stop());
    };
  }, [stars]);

  if (!FESTIVE_ENABLED) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {stars.map((s, i) => (
        <Animated.View
          key={s.id}
          style={[
            styles.star,
            {
              left: `${s.left * 100}%`,
              top: `${s.top * 100}%`,
              width: s.size,
              height: s.size,
              borderRadius: s.size / 2,
              opacity: pulses.current[i],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  star: {
    position: 'absolute',
    backgroundColor: '#fff',
    shadowColor: '#fff',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
});
