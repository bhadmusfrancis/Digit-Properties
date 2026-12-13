import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../contexts/AuthContext';
import { apiFetch } from '../../../lib/api';
import { ScreenHeader } from '../../../components/ScreenHeader';

const TEAL = '#0d9488';

type TrendPost = {
  _id: string;
  title: string;
  category?: string;
  status?: string;
  publishedAt?: string;
  updatedAt?: string;
};

export default function AdminTrendsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [posts, setPosts] = useState<TrendPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'all' | 'draft' | 'published'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('admin/trends', {
        token,
        params: { limit: '50', ...(status !== 'all' ? { status } : {}) },
      });
      const d = await res.json();
      setPosts(Array.isArray(d?.posts) ? d.posts : []);
    } catch {
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, [token, user?.role, status]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const remove = (p: TrendPost) => {
    Alert.alert('Delete post', `Delete "${p.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setBusyId(p._id);
        await apiFetch(`admin/trends/${p._id}`, { method: 'DELETE', token });
        setBusyId(null);
        load();
      } },
    ]);
  };

  const generate = async () => {
    setBusyId('generate');
    try {
      const res = await apiFetch('admin/trends/generate', { method: 'POST', token });
      const d = await res.json().catch(() => ({}));
      Alert.alert(res.ok ? 'Done' : 'Failed', d?.message || d?.error || (res.ok ? 'Trend post generated.' : 'Try again.'));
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
      <ScreenHeader
        title="Trends"
        right={
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Pressable onPress={generate} disabled={busyId === 'generate'}>
              {busyId === 'generate' ? <ActivityIndicator color={TEAL} /> : <Text style={styles.newLink}>Generate</Text>}
            </Pressable>
            <Pressable onPress={() => router.push('/admin/trends/new')}>
              <Text style={styles.newLink}>+ New</Text>
            </Pressable>
          </View>
        }
      />
      <View style={styles.filterRow}>
        {(['all', 'draft', 'published'] as const).map((f) => (
          <Pressable key={f} style={[styles.pill, status === f && styles.pillActive]} onPress={() => setStatus(f)}>
            <Text style={[styles.pillText, status === f && styles.pillTextActive]}>{f}</Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(p) => p._id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No posts.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Pressable onPress={() => router.push(`/admin/trends/${item._id}`)}>
                <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
              </Pressable>
              <View style={styles.cardRow}>
                <Text style={styles.meta}>
                  {item.category || '—'} · {item.status || 'draft'}
                  {item.publishedAt ? ` · ${new Date(item.publishedAt).toLocaleDateString('en-NG')}` : ''}
                </Text>
                <Pressable onPress={() => remove(item)} disabled={busyId === item._id}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          )}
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
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  newLink: { fontSize: 15, fontWeight: '600', color: TEAL },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155', textTransform: 'capitalize' },
  pillTextActive: { color: '#fff' },
  list: { padding: 16, paddingTop: 0, paddingBottom: 40 },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 40 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  meta: { fontSize: 12, color: '#64748b', textTransform: 'capitalize' },
  deleteText: { fontSize: 13, fontWeight: '600', color: '#dc2626' },
});
