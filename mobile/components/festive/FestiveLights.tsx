import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { FESTIVE_ENABLED, FESTIVE_BULB_COLORS } from '../../lib/festive';

/** String of glowing Christmas bulbs hung along a wire. */
export function FestiveLights({ bulbs = 24, style }: { bulbs?: number; style?: object }) {
  const pulses = useRef<Animated.Value[]>([]);
  if (pulses.current.length !== bulbs) {
    pulses.current = Array.from({ length: bulbs }, () => new Animated.Value(1));
  }

  useEffect(() => {
    if (!FESTIVE_ENABLED) return;
    const anims = pulses.current.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 0.4, duration: 900, useNativeDriver: true }),
          Animated.timing(v, { toValue: 1, duration: 900, useNativeDriver: true }),
        ])
      )
    );
    const timers = anims.map((a, i) => setTimeout(() => a.start(), (i % 9) * 210));
    return () => {
      timers.forEach(clearTimeout);
      anims.forEach((a) => a.stop());
    };
  }, [bulbs]);

  if (!FESTIVE_ENABLED) return null;

  return (
    <View style={[styles.string, style]} pointerEvents="none">
      {Array.from({ length: bulbs }, (_, i) => {
        const color = FESTIVE_BULB_COLORS[i % FESTIVE_BULB_COLORS.length];
        return (
          <Animated.View
            key={i}
            style={[
              styles.bulb,
              i % 3 === 0 ? styles.bulbTiltLeft : i % 3 === 2 ? styles.bulbTiltRight : null,
              {
                backgroundColor: color,
                shadowColor: color,
                opacity: pulses.current[i],
                marginTop: i % 2 === 0 ? 5 : 8,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  string: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingBottom: 2,
    borderTopWidth: 2,
    borderTopColor: 'rgba(51, 65, 85, 0.45)',
  },
  bulb: {
    width: 9,
    height: 14,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 5,
    elevation: 3,
  },
  bulbTiltLeft: { transform: [{ rotate: '-9deg' }] },
  bulbTiltRight: { transform: [{ rotate: '9deg' }] },
});
