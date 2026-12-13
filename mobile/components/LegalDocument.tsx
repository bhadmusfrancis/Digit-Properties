import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../lib/theme';
import type { LegalDoc, LegalRun } from '../lib/legal-content';

function Runs({ runs, style }: { runs: LegalRun[]; style?: object }) {
  const router = useRouter();
  const open = (route: string) => {
    if (route.startsWith('/')) router.push(route as never);
    else Linking.openURL(route).catch(() => {});
  };
  return (
    <Text style={style}>
      {runs.map((r, i) => (
        <Text
          key={i}
          style={[r.bold && styles.bold, r.route && styles.link]}
          onPress={r.route ? () => open(r.route!) : undefined}
          suppressHighlighting={!r.route}
        >
          {r.text}
        </Text>
      ))}
    </Text>
  );
}

export function LegalDocument({ doc }: { doc: LegalDoc }) {
  const updated = new Date().toLocaleDateString('en-NG', { dateStyle: 'long' });
  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{doc.title}</Text>
      <Text style={styles.updated}>Last updated: {updated}</Text>
      <Runs runs={doc.intro} style={styles.intro} />
      {doc.sections.map((s) => (
        <View key={s.heading} style={styles.section}>
          <Text style={styles.heading}>{s.heading}</Text>
          {s.blocks.map((b, i) =>
            b.type === 'ul' ? (
              <View key={i} style={styles.list}>
                {b.items.map((item, j) => (
                  <View key={j} style={styles.liRow}>
                    <Text style={styles.bullet}>•</Text>
                    <View style={styles.liText}>
                      <Runs runs={item} style={styles.li} />
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Runs key={i} runs={b.runs} style={styles.p} />
            )
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  updated: { marginTop: 6, fontSize: 13, color: colors.muted },
  intro: { marginTop: 14, fontSize: 15, lineHeight: 23, color: colors.body },
  section: { marginTop: 22 },
  heading: { fontSize: 17, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  p: { fontSize: 15, lineHeight: 23, color: colors.body, marginBottom: 10 },
  list: { marginBottom: 10 },
  liRow: { flexDirection: 'row', gap: 8, marginBottom: 6, paddingLeft: 4 },
  bullet: { color: colors.primary, fontSize: 15, lineHeight: 23, fontWeight: '700', width: 14 },
  liText: { flex: 1 },
  li: { fontSize: 15, lineHeight: 23, color: colors.body },
  bold: { fontWeight: '700', color: colors.ink },
  link: { color: colors.primary, fontWeight: '600' },
});
