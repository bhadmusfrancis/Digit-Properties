import { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { colors, radius } from '../../lib/theme';

type Offer = {
  _id: string;
  amount: number;
  status: string;
  message?: string;
  buyer?: { name?: string } | null;
  createdAt?: string;
};

type Props = {
  listingId: string;
  token: string | null;
  isOwner: boolean;
  onNeedAuth: () => void;
};

export function OffersCard({ listingId, token, isOwner, onNeedAuth }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [listingPrice, setListingPrice] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`listings/${listingId}/offers`, { token });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return;
      setEnabled(!!d.offersEnabled);
      setListingPrice(typeof d.listingPrice === 'number' ? d.listingPrice : null);
      setOffers(Array.isArray(d.offers) ? d.offers : []);
    } finally {
      setLoaded(true);
    }
  }, [listingId, token]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!token) return onNeedAuth();
    const n = Number(amount.replace(/[^\d.]/g, ''));
    if (!n || n <= 0) return Alert.alert('Enter a valid amount');
    setBusy(true);
    try {
      const res = await apiFetch(`listings/${listingId}/offers`, {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: n, message: message.trim() || undefined, isProfessional: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Offer not sent', d?.error || 'Please try again.');
      setShowForm(false);
      setAmount('');
      setMessage('');
      await load();
      Alert.alert('Offer sent', 'The seller will respond to your offer.');
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return null;
  if (!enabled && offers.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Offers</Text>
      {offers.map((o) => (
        <View key={o._id} style={styles.offerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.offerMeta}>{isOwner ? o.buyer?.name || 'Buyer' : 'Your offer'}</Text>
            <Text style={styles.offerAmount}>{formatPrice(o.amount)}</Text>
            {!!o.message && <Text style={styles.offerMsg} numberOfLines={2}>{o.message}</Text>}
          </View>
          <Text style={[styles.badge, o.status === 'negotiating' ? styles.badgeAmber : o.status === 'accepted' ? styles.badgeGreen : styles.badgeGray]}>
            {o.status.replace(/_/g, ' ')}
          </Text>
        </View>
      ))}

      {enabled && !isOwner && !showForm && (
        <Pressable style={styles.btn} onPress={() => (token ? setShowForm(true) : onNeedAuth())}>
          <Text style={styles.btnText}>Make an offer</Text>
        </Pressable>
      )}
      {isOwner && offers.length > 0 && (
        <Text style={styles.hint}>Manage offers from Dashboard → Offers.</Text>
      )}

      {showForm && (
        <View style={styles.form}>
          {listingPrice != null && <Text style={styles.hint}>Asking price: {formatPrice(listingPrice)}</Text>}
          <TextInput
            style={styles.input}
            placeholder="Your offer (₦)"
            placeholderTextColor={colors.faint}
            keyboardType="numeric"
            value={amount}
            onChangeText={setAmount}
          />
          <TextInput
            style={styles.input}
            placeholder="Message to seller (optional)"
            placeholderTextColor={colors.faint}
            value={message}
            onChangeText={setMessage}
          />
          <View style={styles.formRow}>
            <Pressable style={styles.cancel} onPress={() => setShowForm(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.btn, { flex: 1 }, busy && styles.disabled]} disabled={busy} onPress={submit}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Send offer</Text>}
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
  },
  section: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 10 },
  offerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: 10 },
  offerMeta: { fontSize: 13, color: colors.muted },
  offerAmount: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: 2 },
  offerMsg: { fontSize: 13, color: colors.body, marginTop: 4 },
  badge: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, overflow: 'hidden', textTransform: 'capitalize' },
  badgeAmber: { backgroundColor: '#fef3c7', color: '#b45309' },
  badgeGreen: { backgroundColor: '#d1fae5', color: '#047857' },
  badgeGray: { backgroundColor: '#f1f5f9', color: '#64748b' },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  disabled: { opacity: 0.6 },
  hint: { fontSize: 13, color: colors.muted, marginTop: 8 },
  form: { marginTop: 10, gap: 10 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
  cancel: { paddingHorizontal: 14, paddingVertical: 12 },
  cancelText: { color: colors.muted, fontWeight: '600' },
});
