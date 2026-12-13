import { View, StyleSheet } from 'react-native';
import { colors, radius } from '../lib/theme';

export function ListingCardSkeleton({ compact }: { compact?: boolean }) {
  return (
    <View style={[styles.card, compact && styles.compact]}>
      <View style={[styles.image, compact && styles.imageCompact]} />
      <View style={styles.body}>
        <View style={styles.lineLg} />
        <View style={styles.line} />
        <View style={[styles.line, { width: '50%' }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 16,
  },
  compact: { width: 260, marginRight: 14, marginBottom: 0 },
  image: { height: 200, backgroundColor: '#e2e8f0' },
  imageCompact: { height: 150 },
  body: { padding: 14, gap: 8 },
  lineLg: { height: 18, width: '42%', backgroundColor: '#e2e8f0', borderRadius: 6 },
  line: { height: 12, width: '88%', backgroundColor: '#eef2f6', borderRadius: 6 },
});
