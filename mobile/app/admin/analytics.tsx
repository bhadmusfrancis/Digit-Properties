import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';
const PERIODS = [
  { id: '24h', label: '24h' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
] as const;

type Report = {
  summary?: {
    totalViews?: number;
    uniqueVisitors?: number;
    countriesReached?: number;
    avgPagesPerVisitor?: number;
    bounceRatePercent?: number;
    viewsChangePercent?: number;
    visitorsChangePercent?: number;
    peakHourUtc?: number;
  };
  topPages?: { path: string; title?: string; views: number; percent?: number }[];
  viewsByCountry?: { countryCode: string; countryName?: string; flag?: string; views: number; percent?: number }[];
  trafficSources?: { source: string; percent?: number }[];
};

export default function AdminAnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [period, setPeriod] = useState<string>('7d');
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('admin/analytics', { token, params: { period } });
      const d = await res.json();
      setReport(res.ok ? d : null);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [token, user?.role, period]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (user?.role !== 'admin') {
    return (
      <View style={[styles.center, { paddingTop: topPad }]}>
        <Text style={styles.msg}>Admin only.</Text>
      </View>
    );
  }

  const s = report?.summary;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Analytics" />
      <ScrollView contentContainerStyle={styles.list}>
        <Text style={styles.title}>Traffic analytics</Text>
        <View style={styles.filterRow}>
          {PERIODS.map((p) => (
            <Pressable key={p.id} style={[styles.pill, period === p.id && styles.pillActive]} onPress={() => setPeriod(p.id)}>
              <Text style={[styles.pillText, period === p.id && styles.pillTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : !report ? (
          <Text style={styles.empty}>Could not load analytics.</Text>
        ) : (
          <>
            <View style={styles.statGrid}>
              <View style={styles.stat}><Text style={styles.statValue}>{s?.totalViews?.toLocaleString() ?? '—'}</Text><Text style={styles.statLabel}>Page views</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{s?.uniqueVisitors?.toLocaleString() ?? '—'}</Text><Text style={styles.statLabel}>Visitors</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{s?.countriesReached ?? '—'}</Text><Text style={styles.statLabel}>Countries</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{s?.avgPagesPerVisitor ?? '—'}</Text><Text style={styles.statLabel}>Pages / visitor</Text></View>
            </View>
            {s?.viewsChangePercent != null && (
              <Text style={styles.muted}>
                vs previous period: {s.viewsChangePercent >= 0 ? '+' : ''}{s.viewsChangePercent}% views
                {s.visitorsChangePercent != null ? `, ${s.visitorsChangePercent >= 0 ? '+' : ''}${s.visitorsChangePercent}% visitors` : ''}
              </Text>
            )}

            {!!report.topPages?.length && (
              <>
                <Text style={styles.sectionTitle}>Top pages</Text>
                {report.topPages.slice(0, 15).map((p) => (
                  <View key={p.path} style={styles.row}>
                    <Text style={styles.rowText} numberOfLines={1}>{p.title || p.path}</Text>
                    <Text style={styles.rowValue}>{p.views.toLocaleString()}{p.percent != null ? ` (${p.percent}%)` : ''}</Text>
                  </View>
                ))}
              </>
            )}

            {!!report.viewsByCountry?.length && (
              <>
                <Text style={styles.sectionTitle}>Views by country</Text>
                {report.viewsByCountry.slice(0, 15).map((c) => (
                  <View key={c.countryCode} style={styles.row}>
                    <Text style={styles.rowText}>{c.flag ? `${c.flag} ` : ''}{c.countryName || c.countryCode}</Text>
                    <Text style={styles.rowValue}>{c.views.toLocaleString()}{c.percent != null ? ` (${c.percent}%)` : ''}</Text>
                  </View>
                ))}
              </>
            )}

            {!!report.trafficSources?.length && (
              <>
                <Text style={styles.sectionTitle}>Traffic sources</Text>
                {report.trafficSources.slice(0, 10).map((t) => (
                  <View key={t.source} style={styles.row}>
                    <Text style={styles.rowText}>{t.source}</Text>
                    <Text style={styles.rowValue}>{t.percent != null ? `${t.percent}%` : ''}</Text>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  msg: { fontSize: 16, color: '#64748b' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  filterRow: { flexDirection: 'row', gap: 8, marginVertical: 14 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  pillTextActive: { color: '#fff' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '47%', backgroundColor: '#fff', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#e2e8f0' },
  statValue: { fontSize: 22, fontWeight: '700', color: TEAL },
  statLabel: { fontSize: 13, color: '#64748b', marginTop: 4 },
  muted: { fontSize: 13, color: '#64748b', marginTop: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 24, marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: '#e2e8f0', gap: 10 },
  rowText: { fontSize: 13, color: '#0f172a', flex: 1 },
  rowValue: { fontSize: 13, fontWeight: '600', color: '#475569' },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 40 },
});
