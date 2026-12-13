import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type Offer = {
  _id: string;
  listingId: string;
  listing?: { _id: string; title?: string; price?: number; location?: { city?: string; state?: string } } | null;
  amount: number;
  status: string;
  yourRole: 'buyer' | 'seller';
  maintainAmount?: number;
  sellerCounterLocked?: boolean;
  listingPriceAtCreate?: number;
  buyer?: { name?: string } | null;
  seller?: { name?: string } | null;
  createdAt?: string;
  canCounter?: boolean;
  canMaintain?: boolean;
  canAccept?: boolean;
  canDecline?: boolean;
  canWithdraw?: boolean;
};

export default function OffersScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [counterFor, setCounterFor] = useState<string | null>(null);
  const [counterAmount, setCounterAmount] = useState('');
  const [counterMessage, setCounterMessage] = useState('');

  const load = useCallback(async () => {
    if (!token) return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('dashboard/offers', { token });
      const d = await res.json();
      setOffers(Array.isArray(d?.offers) ? d.offers : []);
    } catch {
      setOffers([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const act = async (offer: Offer, action: string, amount?: number, message?: string) => {
    if (!token) return;
    setBusyId(offer._id);
    try {
      const res = await apiFetch(`listings/${offer.listingId}/offers/${offer._id}`, {
        method: 'PATCH',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, amount, message }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) Alert.alert('Could not update offer', d?.error || 'Please try again.');
      await load();
    } finally {
      setBusyId(null);
      setCounterFor(null);
      setCounterAmount('');
      setCounterMessage('');
    }
  };

  const submitCounter = (offer: Offer) => {
    const amount = Number(counterAmount.replace(/[^\d.]/g, ''));
    if (!amount || amount <= 0) return Alert.alert('Enter a valid amount');
    act(offer, 'counter', amount, counterMessage.trim() || undefined);
  };

  const statusLabel = (s: string) => s.replace(/_/g, ' ');

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Offers" />
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.sub}>Offers you made and offers on your listings.</Text>
        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : offers.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No offers yet</Text>
            <Text style={styles.emptySub}>Offers on for-sale listings appear here.</Text>
          </View>
        ) : (
          offers.map((o) => (
            <View key={o._id} style={styles.card}>
              <Pressable onPress={() => router.push(`/listings/${o.listingId}`)}>
                <Text style={styles.cardTitle} numberOfLines={2}>{o.listing?.title || 'Listing'}</Text>
              </Pressable>
              <Text style={styles.meta}>
                {o.yourRole === 'buyer' ? `You offered to ${o.seller?.name || 'seller'}` : `${o.buyer?.name || 'Buyer'} offered on your listing`}
              </Text>
              <View style={styles.row}>
                <Text style={styles.amount}>{formatPrice(o.amount)}</Text>
                <Text style={[styles.badge, o.status === 'negotiating' ? styles.badgeAmber : o.status === 'accepted' ? styles.badgeGreen : styles.badgeGray]}>
                  {statusLabel(o.status)}
                </Text>
              </View>
              {o.status === 'negotiating' && busyId !== o._id ? (
                <View style={styles.actions}>
                  {o.canCounter && (
                    <Pressable style={styles.btn} onPress={() => setCounterFor(counterFor === o._id ? null : o._id)}>
                      <Text style={styles.btnText}>Counter</Text>
                    </Pressable>
                  )}
                  {o.canMaintain && o.maintainAmount != null && (
                    <Pressable style={styles.btn} onPress={() => act(o, 'maintain')}>
                      <Text style={styles.btnText}>Maintain {formatPrice(o.maintainAmount)}</Text>
                    </Pressable>
                  )}
                  {o.canAccept && (
                    <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => act(o, 'accept')}>
                      <Text style={[styles.btnText, styles.btnTextWhite]}>Accept</Text>
                    </Pressable>
                  )}
                  {o.canDecline && (
                    <Pressable style={styles.btn} onPress={() => act(o, 'decline')}>
                      <Text style={styles.btnText}>Decline</Text>
                    </Pressable>
                  )}
                  {o.canWithdraw && (
                    <Pressable style={styles.btn} onPress={() => act(o, 'withdraw')}>
                      <Text style={styles.btnText}>Withdraw</Text>
                    </Pressable>
                  )}
                </View>
              ) : busyId === o._id ? (
                <ActivityIndicator color={TEAL} style={{ marginTop: 12 }} />
              ) : null}
              {counterFor === o._id && (
                <View style={styles.counterBox}>
                  <TextInput
                    style={styles.input}
                    placeholder="Counter amount (₦)"
                    placeholderTextColor="#94a3b8"
                    keyboardType="numeric"
                    value={counterAmount}
                    onChangeText={setCounterAmount}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Message (optional)"
                    placeholderTextColor="#94a3b8"
                    value={counterMessage}
                    onChangeText={setCounterMessage}
                  />
                  <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => submitCounter(o)}>
                    <Text style={[styles.btnText, styles.btnTextWhite]}>Send counter-offer</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 14, color: '#64748b', marginTop: 4, marginBottom: 16 },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a' },
  emptySub: { fontSize: 14, color: '#64748b', marginTop: 8, textAlign: 'center' },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a' },
  meta: { fontSize: 13, color: '#64748b', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  amount: { fontSize: 18, fontWeight: '700', color: TEAL },
  badge: { fontSize: 12, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden', textTransform: 'capitalize' },
  badgeAmber: { backgroundColor: '#fef3c7', color: '#b45309' },
  badgeGreen: { backgroundColor: '#d1fae5', color: '#047857' },
  badgeGray: { backgroundColor: '#f1f5f9', color: '#64748b' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: '#f1f5f9' },
  btnPrimary: { backgroundColor: TEAL },
  btnText: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  btnTextWhite: { color: '#fff' },
  counterBox: { marginTop: 12, gap: 8 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a' },
});
