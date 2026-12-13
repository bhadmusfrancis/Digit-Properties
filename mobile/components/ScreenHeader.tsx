import type { ReactNode } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../lib/theme';

type Props = {
  title?: string;
  right?: ReactNode;
  onBack?: () => void;
  /** Extra content rendered under the row (e.g. a subtitle or filter pills). */
  children?: ReactNode;
};

/** Shared top nav bar: back chevron, optional title, optional right action. */
export function ScreenHeader({ title, right, onBack, children }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={[styles.bar, { paddingTop: (insets.top || 0) + 8 }]}>
      <View style={styles.row}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack ?? (() => router.back())}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        </Pressable>
        {title ? (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          <View style={styles.flex} />
        )}
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    marginRight: 10,
  },
  title: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.ink },
  flex: { flex: 1 },
  right: { flexDirection: 'row', alignItems: 'center', marginLeft: 10 },
});
