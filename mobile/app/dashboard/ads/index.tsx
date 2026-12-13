import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Image,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../contexts/AuthContext';
import { apiFetch } from '../../../lib/api';
import { formatPrice } from '../../../lib/format';
import { ScreenHeader } from '../../../components/ScreenHeader';

const TEAL = '#0d9488';

export const AD_PLACEMENT_LABELS: Record<string, string> = {
  home_featured: 'Homepage featured',
  search: 'Listing search page',
  listing_detail: 'Listing detail page',
  trends: 'Trends pages',
};

type UserAd = {
  _id: string;
  placement: string;
  media?: { url?: string; type?: string };
  startDate?: string;
  endDate?: string;
  targetUrl?: string;
  status: string;
  amountPaid?: number;
};

export default function MyAdsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [ads, setAds] = useState<UserAd[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('ads', { token });
      const d = await res.json();
      setAds(Array.isArray(d?.ads) ? d.ads : []);
    } catch {
      setAds([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: (insets.top || 0) + 20 }]}>
        <Text style={styles.muted}>Sign in to manage ads.</Text>
      </View>
    );
  }

  const statusColor = (s: string) =>
    s === 'active' || s === 'approved' ? styles.badgeGreen : s === 'rejected' ? styles.badgeRed : styles.badgeAmber;

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="My ads"
        right={
          <Pressable style={styles.newBtn} onPress={() => router.push('/dashboard/ads/new')}>
            <Text style={styles.newBtnText}>+ Create ad</Text>
          </Pressable>
        }
      />
      <View style={styles.titleRow}>
        <Text style={styles.sub}>Promote your business on Digit Properties.</Text>
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={ads}
          keyExtractor={(a) => a._id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No ads yet</Text>
              <Text style={styles.muted}>Create an ad to reach property seekers.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              {item.media?.type === 'image' && !!item.media.url && (
                <Image source={{ uri: item.media.url }} style={styles.media} />
              )}
              <View style={styles.cardBody}>
                <View style={styles.cardRow}>
                  <Text style={styles.cardTitle}>{AD_PLACEMENT_LABELS[item.placement] || item.placement}</Text>
                  <Text style={[styles.badge, statusColor(item.status)]}>{item.status.replace(/_/g, ' ')}</Text>
                </View>
                <Text style={styles.meta}>
                  {item.startDate ? new Date(item.startDate).toLocaleDateString('en-NG') : '—'}
                  {' → '}
                  {item.endDate ? new Date(item.endDate).toLocaleDateString('en-NG') : '—'}
                </Text>
                {!!item.amountPaid && <Text style={styles.meta}>{formatPrice(item.amountPaid)}</Text>}
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  titleRow: { paddingHorizontal: 16, paddingTop: 16 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 14, color: '#64748b', marginTop: 4 },
  newBtn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 13, alignItems: 'center', margin: 16 },
  newBtnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a', marginBottom: 8 },
  muted: { fontSize: 14, color: '#64748b' },
  card: { backgroundColor: '#fff', borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden' },
  media: { width: '100%', height: 140, backgroundColor: '#e2e8f0' },
  cardBody: { padding: 14 },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#0f172a', flex: 1 },
  meta: { fontSize: 13, color: '#64748b', marginTop: 6 },
  badge: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', textTransform: 'capitalize' },
  badgeGreen: { backgroundColor: '#d1fae5', color: '#047857' },
  badgeAmber: { backgroundColor: '#fef3c7', color: '#b45309' },
  badgeRed: { backgroundColor: '#fee2e2', color: '#b91c1c' },
});
