import { ScrollView, Pressable, Text, StyleSheet } from 'react-native';
import { colors, radius } from '../lib/theme';

export type Pill = { id: string; label: string };

type Props = {
  pills: Pill[];
  activeId: string;
  onChange: (id: string) => void;
};

export function FilterPills({ pills, activeId, onChange }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {pills.map((p) => {
        const active = p.id === activeId;
        return (
          <Pressable
            key={p.id}
            onPress={() => onChange(p.id)}
            style={[styles.pill, active && styles.pillOn]}
          >
            <Text style={[styles.label, active && styles.labelOn]}>{p.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 4 },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  pillOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  label: { fontSize: 14, fontWeight: '600', color: colors.body },
  labelOn: { color: '#fff' },
});
