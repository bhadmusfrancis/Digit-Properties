import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator,
  TextInput, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type Coupon = {
  _id: string;
  code: string;
  amount: number;
  maxRedemptions?: number;
  redeemedCount?: number;
  expiresAt?: string;
  active?: boolean;
  description?: string;
};

export default function AdminCouponsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const [maxRedemptions, setMaxRedemptions] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('admin/coupons', { token });
      const d = await res.json();
      setCoupons(Array.isArray(d) ? d : []);
    } catch {
      setCoupons([]);
    } finally {
      setLoading(false);
    }
  }, [token, user?.role]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const create = async () => {
    const n = Number(amount.replace(/[^\d]/g, ''));
    if (!n || n <= 0) return Alert.alert('Enter the wallet credit amount (₦)');
    if (expiresAt.trim() && Number.isNaN(Date.parse(expiresAt.trim()))) {
      return Alert.alert('Expiry', 'Use YYYY-MM-DD format.');
    }
    setBusy(true);
    try {
      const res = await apiFetch('admin/coupons', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim() || undefined,
          amount: n,
          maxRedemptions: Math.max(1, parseInt(maxRedemptions, 10) || 1),
          expiresAt: expiresAt.trim() || undefined,
          description: description.trim() || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Failed', d?.error || 'Try again.');
      setShowForm(false);
      setCode(''); setAmount(''); setMaxRedemptions(''); setExpiresAt(''); setDescription('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (c: Coupon) => {
    await apiFetch(`admin/coupons/${c._id}`, {
      method: 'PATCH',
      token,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !(c.active !== false) }),
    });
    load();
  };

  const remove = (c: Coupon) => {
    Alert.alert('Delete coupon', `Delete ${c.code}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await apiFetch(`admin/coupons/${c._id}`, { method: 'DELETE', token });
        load();
      } },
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
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader
        title="Coupons"
        right={
          <Pressable onPress={() => setShowForm((v) => !v)}>
            <Text style={styles.newLink}>{showForm ? 'Cancel' : '+ New'}</Text>
          </Pressable>
        }
      />

      {showForm && (
        <View style={styles.form}>
          <TextInput style={styles.input} placeholder="Code (blank = auto)" placeholderTextColor="#94a3b8" autoCapitalize="characters" value={code} onChangeText={setCode} />
          <View style={styles.rowGap}>
            <TextInput style={[styles.input, styles.half]} placeholder="Amount ₦" placeholderTextColor="#94a3b8" keyboardType="numeric" value={amount} onChangeText={setAmount} />
            <TextInput style={[styles.input, styles.half]} placeholder="Max redemptions" placeholderTextColor="#94a3b8" keyboardType="numeric" value={maxRedemptions} onChangeText={setMaxRedemptions} />
          </View>
          <TextInput style={styles.input} placeholder="Expires (YYYY-MM-DD, optional)" placeholderTextColor="#94a3b8" autoCapitalize="none" value={expiresAt} onChangeText={setExpiresAt} />
          <TextInput style={styles.input} placeholder="Description (optional)" placeholderTextColor="#94a3b8" value={description} onChangeText={setDescription} />
          <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={create}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create coupon</Text>}
          </Pressable>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={coupons}
          keyExtractor={(c) => c._id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No coupons.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <Text style={styles.code}>{item.code}</Text>
                <Text style={styles.amount}>{formatPrice(item.amount)}</Text>
              </View>
              <Text style={styles.meta}>
                {item.redeemedCount ?? 0}/{item.maxRedemptions ?? '∞'} used
                {item.expiresAt ? ` · expires ${new Date(item.expiresAt).toLocaleDateString('en-NG')}` : ''}
                {item.active === false ? ' · inactive' : ''}
              </Text>
              {!!item.description && <Text style={styles.meta}>{item.description}</Text>}
              <View style={styles.actions}>
                <Pressable onPress={() => toggleActive(item)}>
                  <Text style={styles.actionLink}>{item.active === false ? 'Activate' : 'Deactivate'}</Text>
                </Pressable>
                <Pressable onPress={() => remove(item)}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}
    </KeyboardAvoidingView>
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
  form: { margin: 16, marginBottom: 4, backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: '#0f172a' },
  rowGap: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  btn: { backgroundColor: TEAL, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.6 },
  list: { padding: 16, paddingBottom: 40 },
  empty: { textAlign: 'center', color: '#64748b', marginTop: 40 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 16, fontWeight: '700', color: '#0f172a', letterSpacing: 0.5 },
  amount: { fontSize: 15, fontWeight: '700', color: TEAL },
  meta: { fontSize: 13, color: '#475569', marginTop: 5 },
  actions: { flexDirection: 'row', gap: 20, marginTop: 10 },
  actionLink: { fontSize: 14, fontWeight: '600', color: TEAL },
  deleteText: { fontSize: 14, fontWeight: '600', color: '#dc2626' },
});
