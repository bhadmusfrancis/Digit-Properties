import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';
const PAYMENT_REDIRECT = 'digitproperties://payment-complete';

type WalletTx = {
  _id: string;
  amount: number;
  type: 'credit' | 'debit';
  reason?: string;
  balanceAfter?: number;
  description?: string;
  createdAt: string;
};

type PaymentRow = {
  _id: string;
  amount: number;
  purpose?: string;
  gateway?: string;
  status: string;
  createdAt: string;
};

export default function PaymentsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [tab, setTab] = useState<'wallet' | 'history'>('wallet');
  const [balance, setBalance] = useState<number>(0);
  const [transactions, setTransactions] = useState<WalletTx[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [topupAmount, setTopupAmount] = useState('');
  const [coupon, setCoupon] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return setLoading(false);
    setLoading(true);
    try {
      const [wRes, pRes] = await Promise.all([
        apiFetch('me/wallet', { token }),
        apiFetch('me/payments', { token }),
      ]);
      const w = await wRes.json().catch(() => ({}));
      const p = await pRes.json().catch(() => ({}));
      setBalance(Number(w?.balance ?? 0));
      setTransactions(Array.isArray(w?.transactions) ? w.transactions : []);
      setPayments(Array.isArray(p?.payments) ? p.payments : []);
    } catch {
      // keep prior state
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const topup = async () => {
    if (!token) return;
    const amount = Math.floor(Number(topupAmount.replace(/[^\d]/g, '')));
    if (!amount || amount <= 0) return Alert.alert('Enter a top-up amount in naira');
    setBusy(true);
    try {
      const res = await apiFetch('me/wallet/topup', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, client: 'app' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.authorization_url) {
        return Alert.alert('Top-up failed', d?.error || 'Please try again.');
      }
      const result = await WebBrowser.openAuthSessionAsync(d.authorization_url, PAYMENT_REDIRECT);
      if (result.type === 'success' || result.type === 'dismiss' || result.type === 'cancel') {
        await load();
        Alert.alert('Payment', 'If your payment succeeded, your balance will update shortly.');
      }
    } finally {
      setBusy(false);
    }
  };

  const redeem = async () => {
    if (!token) return;
    const code = coupon.trim().toUpperCase();
    if (!code) return;
    setBusy(true);
    try {
      const res = await apiFetch('me/wallet/coupon', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Coupon failed', d?.error || 'Invalid or expired coupon.');
      Alert.alert('Coupon applied', d?.message || `New balance: ${formatPrice(Number(d?.balance ?? 0))}`);
      setCoupon('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: (insets.top || 0) + 20 }]}>
        <Text style={styles.muted}>Sign in to view payments.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Payments" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.sub}>Ad credit wallet, top-ups, coupons, and payment history.</Text>

        <View style={styles.tabRow}>
          {(['wallet', 'history'] as const).map((t) => (
            <Pressable key={t} style={[styles.tab, tab === t && styles.tabActive]} onPress={() => setTab(t)}>
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                {t === 'wallet' ? 'Ad Credit' : 'Payment history'}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : tab === 'wallet' ? (
          <>
            <View style={styles.balanceCard}>
              <Text style={styles.balanceLabel}>Ad credit balance</Text>
              <Text style={styles.balanceValue}>{formatPrice(balance)}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Top up with card</Text>
              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Amount (₦)"
                  placeholderTextColor="#94a3b8"
                  keyboardType="numeric"
                  value={topupAmount}
                  onChangeText={setTopupAmount}
                />
                <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={topup}>
                  <Text style={styles.btnText}>Pay</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Redeem coupon</Text>
              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Coupon code"
                  placeholderTextColor="#94a3b8"
                  autoCapitalize="characters"
                  value={coupon}
                  onChangeText={setCoupon}
                />
                <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={redeem}>
                  <Text style={styles.btnText}>Apply</Text>
                </Pressable>
              </View>
            </View>

            <Text style={styles.sectionLabel}>Wallet activity</Text>
            {transactions.length === 0 ? (
              <Text style={styles.muted}>No wallet transactions yet.</Text>
            ) : (
              transactions.map((t) => (
                <View key={t._id} style={styles.txRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txDesc}>{t.description || t.reason || 'Transaction'}</Text>
                    <Text style={styles.txDate}>{new Date(t.createdAt).toLocaleDateString('en-NG')}</Text>
                  </View>
                  <Text style={[styles.txAmount, t.type === 'credit' ? styles.credit : styles.debit]}>
                    {t.type === 'credit' ? '+' : '−'}{formatPrice(Math.abs(t.amount))}
                  </Text>
                </View>
              ))
            )}
          </>
        ) : (
          <>
            <Text style={styles.sectionLabel}>Card and gateway payments</Text>
            {payments.length === 0 ? (
              <Text style={styles.muted}>No payments yet.</Text>
            ) : (
              payments.map((p) => (
                <View key={p._id} style={styles.txRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txDesc}>
                      {(p.purpose || 'payment').replace(/_/g, ' ')}
                      {p.gateway === 'wallet' ? ' · wallet' : ''}
                    </Text>
                    <Text style={styles.txDate}>{new Date(p.createdAt).toLocaleDateString('en-NG')}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.txAmount}>{formatPrice(p.amount)}</Text>
                    <Text style={[
                      styles.status,
                      p.status === 'success' ? styles.statusGreen : p.status === 'failed' ? styles.statusRed : styles.statusAmber,
                    ]}>
                      {p.status}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 14, color: '#64748b', marginTop: 4, marginBottom: 16 },
  tabRow: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 12, padding: 4, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: '#fff' },
  tabText: { fontSize: 14, fontWeight: '600', color: '#64748b' },
  tabTextActive: { color: TEAL },
  balanceCard: { backgroundColor: TEAL, borderRadius: 16, padding: 24, marginBottom: 16 },
  balanceLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 14 },
  balanceValue: { color: '#fff', fontSize: 30, fontWeight: '700', marginTop: 4 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#0f172a', marginBottom: 10 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a' },
  btn: { backgroundColor: TEAL, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  btnText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.6 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 20, marginBottom: 10 },
  muted: { fontSize: 14, color: '#64748b' },
  txRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  txDesc: { fontSize: 14, color: '#0f172a', textTransform: 'capitalize' },
  txDate: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  txAmount: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  credit: { color: '#047857' },
  debit: { color: '#b91c1c' },
  status: { fontSize: 11, fontWeight: '600', marginTop: 4, textTransform: 'capitalize' },
  statusGreen: { color: '#047857' },
  statusRed: { color: '#b91c1c' },
  statusAmber: { color: '#b45309' },
});
