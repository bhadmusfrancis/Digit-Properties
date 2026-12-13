import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Image, Linking, Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { AD_PLACEMENT_LABELS } from '../dashboard/ads/index';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type Ad = {
  _id: string;
  placement: string;
  status: string;
  media?: { url?: string; type?: string };
  startDate?: string;
  endDate?: string;
  targetUrl?: string;
  amountPaid?: number;
  userId?: { name?: string; email?: string } | string;
};

export default function AdminAdsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending_approval' | 'approved' | 'rejected' | 'active' | 'expired'>('pending_approval');
  const [busyId, setBusyId] = useState<string | null>(null);
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('admin/ads', { token, params: { status: filter } });
      const d = await res.json();
      setAds(Array.isArray(d?.ads) ? d.ads : []);
    } catch {
      setAds([]);
    } finally {
      setLoading(false);
    }
  }, [token, user?.role, filter]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const setStatus = async (ad: Ad, status: 'approved' | 'rejected') => {
    if (!token) return;
    setBusyId(ad._id);
    try {
      const res = await apiFetch(`admin/ads/${ad._id}`, {
        method: 'PATCH',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) Alert.alert('Failed', d?.error || 'Try again.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  if (user?.role !== 'admin') {
    return (
      <View style={[styles.center, { paddingTop: topPad }]}>
        <Text style={styles.msg}>Admin only.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Ad moderation" />
      <View style={styles.filterRow}>
        {(['pending_approval', 'approved', 'rejected', 'active', 'expired'] as const).map((f) => (
          <Pressable key={f} style={[styles.pill, filter === f && styles.pillActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.pillText, filter === f && styles.pillTextActive]}>{f.replace(/_/g, ' ')}</Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={ads}
          keyExtractor={(a) => a._id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No {filter.replace(/_/g, ' ')} ads.</Text>}
          renderItem={({ item }) => {
            const u = typeof item.userId === 'object' ? item.userId : null;
            return (
              <View style={styles.card}>
                {item.media?.type === 'image' && !!item.media.url && (
                  <Pressable onPress={() => Linking.openURL(item.media!.url!)}>
                    <Image source={{ uri: item.media.url }} style={styles.media} />
                  </Pressable>
                )}
                <View style={styles.row}>
                  <Text style={styles.name}>{AD_PLACEMENT_LABELS[item.placement] || item.placement}</Text>
                  {!!item.amountPaid && <Text style={styles.amount}>{formatPrice(item.amountPaid)}</Text>}
                </View>
                {!!u && <Text style={styles.meta}>{u.name || ''} {u.email ? `<${u.email}>` : ''}</Text>}
                <Text style={styles.meta}>
                  {item.startDate ? new Date(item.startDate).toLocaleDateString('en-NG') : '—'} →{' '}
                  {item.endDate ? new Date(item.endDate).toLocaleDateString('en-NG') : '—'}
                </Text>
                {!!item.targetUrl && (
                  <Pressable onPress={() => Linking.openURL(item.targetUrl!)}>
                    <Text style={styles.link} numberOfLines={1}>{item.targetUrl}</Text>
                  </Pressable>
                )}
                {item.status === 'pending_approval' && (
                  busyId === item._id ? (
                    <ActivityIndicator color={TEAL} style={{ marginTop: 10 }} />
                  ) : (
                    <View style={styles.actions}>
                      <Pressable style={[styles.btn, styles.approve]} onPress={() => setStatus(item, 'approved')}>
                        <Text style={styles.btnTextWhite}>Approve</Text>
                      </Pressable>
                      <Pressable style={[styles.btn, styles.reject]} onPress={() => setStatus(item, 'rejected')}>
                        <Text style={styles.btnTextWhite}>Reject</Text>
                      </Pressable>
                    </View>
                  )
                )}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  msg: { fontSize: 16, color: '#64748b' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a', paddingHorizontal: 16, paddingTop: 16 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 12, fontWeight: '600', color: '#334155', textTransform: 'capitalize' },
  pillTextActive: { color: '#fff' },
  list: { padding: 16, paddingTop: 0, paddingBottom: 40 },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 40 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  media: { width: '100%', height: 120, borderRadius: 8, marginBottom: 10, backgroundColor: '#e2e8f0' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 15, fontWeight: '600', color: '#0f172a', flex: 1 },
  amount: { fontSize: 14, fontWeight: '700', color: TEAL },
  meta: { fontSize: 13, color: '#475569', marginTop: 4 },
  link: { fontSize: 13, color: '#0c4a6e', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  approve: { backgroundColor: TEAL },
  reject: { backgroundColor: '#dc2626' },
  btnTextWhite: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
