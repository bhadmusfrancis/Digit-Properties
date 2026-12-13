import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator,
  Alert, Image, Linking, ScrollView,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type VReq = {
  _id: string;
  type: string;
  status: string;
  message?: string;
  companyPosition?: string;
  documentUrls?: string[];
  createdAt?: string;
  userId?: { _id?: string; name?: string; email?: string; phone?: string; role?: string; companyPosition?: string };
};

const TYPE_LABELS: Record<string, string> = {
  verified_individual: 'Verified Individual',
  registered_agent: 'Registered Agent',
  registered_developer: 'Registered Developer',
};

export default function AdminVerificationScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [requests, setRequests] = useState<VReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('admin/verification-requests', { token, params: { status: filter } });
      const d = await res.json();
      setRequests(Array.isArray(d) ? d : []);
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [token, user?.role, filter]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const act = async (req: VReq, action: 'approve' | 'reject', reason?: string) => {
    if (!token) return;
    setBusyId(req._id);
    try {
      const res = await apiFetch(`admin/verification-requests/${req._id}/${action}`, {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'reject' ? { reason } : {}),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) Alert.alert('Failed', d?.error || 'Try again.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = (req: VReq) => {
    Alert.alert('Reject request', `Reject ${req.userId?.name || 'this user'}'s request?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reject', style: 'destructive', onPress: () => act(req, 'reject') },
    ]);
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
      <ScreenHeader title="Verification requests" />
      <View style={styles.filterRow}>
        {(['pending', 'approved', 'rejected'] as const).map((f) => (
          <Pressable key={f} style={[styles.pill, filter === f && styles.pillActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.pillText, filter === f && styles.pillTextActive]}>{f}</Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(r) => r._id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No {filter} requests.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.name}>{item.userId?.name || 'User'}</Text>
                <Text style={styles.type}>{TYPE_LABELS[item.type] || item.type}</Text>
              </View>
              <Text style={styles.meta}>{item.userId?.email}{item.userId?.phone ? ` · ${item.userId.phone}` : ''}</Text>
              {!!(item.companyPosition || item.userId?.companyPosition) && (
                <Text style={styles.meta}>Position: {item.companyPosition || item.userId?.companyPosition}</Text>
              )}
              {!!item.message && <Text style={styles.msg2} numberOfLines={3}>{item.message}</Text>}
              {!!item.documentUrls?.length && (
                <ScrollView horizontal style={styles.docs} showsHorizontalScrollIndicator={false}>
                  {item.documentUrls.map((u) => (
                    <Pressable key={u} onPress={() => Linking.openURL(u)}>
                      <Image source={{ uri: u }} style={styles.doc} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              <Text style={styles.date}>{item.createdAt ? new Date(item.createdAt).toLocaleString('en-NG') : ''}</Text>
              {item.status === 'pending' && (
                busyId === item._id ? (
                  <ActivityIndicator color={TEAL} style={{ marginTop: 10 }} />
                ) : (
                  <View style={styles.actions}>
                    <Pressable style={[styles.btn, styles.approve]} onPress={() => act(item, 'approve')}>
                      <Text style={styles.btnTextWhite}>Approve</Text>
                    </Pressable>
                    <Pressable style={[styles.btn, styles.reject]} onPress={() => confirmReject(item)}>
                      <Text style={styles.btnTextWhite}>Reject</Text>
                    </Pressable>
                  </View>
                )
              )}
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
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a', paddingHorizontal: 16, paddingTop: 16 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155', textTransform: 'capitalize' },
  pillTextActive: { color: '#fff' },
  list: { padding: 16, paddingTop: 0, paddingBottom: 40 },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 40 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, fontWeight: '600', color: '#0f172a', flex: 1 },
  type: { fontSize: 12, fontWeight: '600', color: TEAL },
  meta: { fontSize: 13, color: '#475569', marginTop: 4 },
  msg2: { fontSize: 13, color: '#64748b', marginTop: 6, fontStyle: 'italic' },
  docs: { marginTop: 10 },
  doc: { width: 90, height: 90, borderRadius: 8, marginRight: 8, backgroundColor: '#e2e8f0' },
  date: { fontSize: 12, color: '#94a3b8', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  approve: { backgroundColor: TEAL },
  reject: { backgroundColor: '#dc2626' },
  btnTextWhite: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
