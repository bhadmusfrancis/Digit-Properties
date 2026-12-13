import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';
const PAYMENT_REDIRECT = 'digitproperties://payment-complete';

// Mirror of web/src/lib/boost-packages.ts
const BOOST_PACKAGES = [
  { id: 'starter', name: 'Starter', amount: 5000, days: 7, features: ['7 days boost', 'Standard placement'] },
  { id: 'pro', name: 'Pro', amount: 9000, days: 14, features: ['14 days boost', 'Highlighted placement', 'Facebook + Instagram post'] },
  { id: 'premium', name: 'Premium', amount: 18000, days: 30, features: ['30 days boost', 'Featured + highlighted', 'Facebook, Instagram + X post'] },
] as const;

export default function BoostScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { listingId } = useLocalSearchParams<{ listingId?: string }>();
  const { token } = useAuth();
  const [selected, setSelected] = useState<(typeof BOOST_PACKAGES)[number]['id']>('starter');
  const [gateway, setGateway] = useState<'paystack' | 'wallet'>('paystack');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(false);

  const loadWallet = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch('me/wallet', { token });
      const d = await res.json();
      setWalletBalance(Number(d?.balance ?? 0));
    } catch {
      setWalletBalance(null);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { loadWallet(); }, [loadWallet]));

  const pkg = BOOST_PACKAGES.find((p) => p.id === selected)!;
  const canPostSocial = selected !== 'starter';

  const pay = async () => {
    if (!token || !listingId) return;
    setBusy(true);
    try {
      const res = await apiFetch('payments/boost', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId, gateway, packageId: selected, client: 'app' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Boost failed', d?.error || 'Please try again.');
      if (d?.paidWithWallet) {
        setPaid(true);
        setWalletBalance(Number(d?.balance ?? walletBalance ?? 0));
        Alert.alert('Boosted', `Your listing is boosted until ${new Date(d.boostExpiresAt).toLocaleDateString('en-NG')}.`);
        return;
      }
      const url = d?.authorization_url || d?.link;
      if (url) {
        await WebBrowser.openAuthSessionAsync(url, PAYMENT_REDIRECT);
        setPaid(true);
        Alert.alert('Payment', 'If your payment succeeded, the boost will activate shortly.');
      }
    } finally {
      setBusy(false);
    }
  };

  const postToSocial = async () => {
    if (!token || !listingId) return;
    setPosting(true);
    try {
      const res = await apiFetch(`listings/${listingId}/boost-post`, { method: 'POST', token });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Could not post', d?.error || 'Try again later.');
      setPosted(true);
      Alert.alert('Posted', 'Your listing was shared to social media.');
    } finally {
      setPosting(false);
    }
  };

  if (!token) {
    return (
      <View style={[styles.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: '#64748b' }}>Sign in to boost a listing.</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Boost listing" />
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.sub}>More visibility for your property.</Text>

        {BOOST_PACKAGES.map((p) => (
          <Pressable key={p.id} style={[styles.card, selected === p.id && styles.cardActive]} onPress={() => setSelected(p.id)}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>{p.name}</Text>
              <Text style={styles.price}>{formatPrice(p.amount)}</Text>
            </View>
            {p.features.map((f) => (
              <Text key={f} style={styles.feat}>• {f}</Text>
            ))}
          </Pressable>
        ))}

        <Text style={styles.label}>Pay with</Text>
        <View style={styles.pillRow}>
          <Pressable style={[styles.pill, gateway === 'paystack' && styles.pillActive]} onPress={() => setGateway('paystack')}>
            <Text style={[styles.pillText, gateway === 'paystack' && styles.pillTextActive]}>Card (Paystack)</Text>
          </Pressable>
          <Pressable style={[styles.pill, gateway === 'wallet' && styles.pillActive]} onPress={() => setGateway('wallet')}>
            <Text style={[styles.pillText, gateway === 'wallet' && styles.pillTextActive]}>
              Ad credit{walletBalance != null ? ` (${formatPrice(walletBalance)})` : ''}
            </Text>
          </Pressable>
        </View>

        <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={pay}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Boost for {formatPrice(pkg.amount)}</Text>}
        </Pressable>

        {paid && canPostSocial && !posted && (
          <Pressable style={[styles.btn, styles.btnSecondary, posting && styles.disabled]} disabled={posting} onPress={postToSocial}>
            {posting ? <ActivityIndicator color={TEAL} /> : <Text style={styles.btnSecondaryText}>Post to social media</Text>}
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 14, color: '#64748b', marginTop: 4, marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 18, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  cardActive: { borderColor: TEAL, borderWidth: 2 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  price: { fontSize: 16, fontWeight: '700', color: TEAL },
  feat: { fontSize: 14, color: '#475569', marginTop: 4 },
  label: { fontSize: 14, fontWeight: '600', color: '#475569', marginTop: 8, marginBottom: 8 },
  pillRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  pill: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  pillTextActive: { color: '#fff' },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  btnSecondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: TEAL, marginTop: 12 },
  btnSecondaryText: { color: TEAL, fontWeight: '600', fontSize: 15 },
  disabled: { opacity: 0.6 },
});
