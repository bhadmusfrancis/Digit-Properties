import { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { apiFetch } from '../../lib/api';
import { colors, radius } from '../../lib/theme';

type Review = {
  _id: string;
  rating: number;
  text?: string;
  createdAt?: string;
  reviewerId?: { name?: string };
};

type Props = {
  listingId: string;
  revieweeId: string;
  canReview: boolean;
  token: string | null;
  onNeedAuth: () => void;
};

export function ReviewsCard({ listingId, revieweeId, canReview, token, onNeedAuth }: Props) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [stats, setStats] = useState<{ avgRating: number; totalReviews: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('reviews', { params: { listingId } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return;
      setReviews(Array.isArray(d.reviews) ? d.reviews : []);
      setStats(d.stats || null);
    } finally {
      setLoaded(true);
    }
  }, [listingId]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!token) return onNeedAuth();
    if (!rating) return Alert.alert('Tap a star rating');
    setBusy(true);
    try {
      const res = await apiFetch('reviews', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId, revieweeId, rating, text: text.trim() || undefined }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Review failed', typeof d?.error === 'string' ? d.error : 'Please try again.');
      setShowForm(false);
      setRating(0);
      setText('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return null;
  if (!canReview && reviews.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.section}>
        Reviews{stats && stats.totalReviews > 0 ? ` · ★ ${stats.avgRating.toFixed(1)} (${stats.totalReviews})` : ''}
      </Text>
      {reviews.map((r) => (
        <View key={r._id} style={styles.reviewRow}>
          <View style={styles.reviewHead}>
            <Text style={styles.reviewer}>{r.reviewerId?.name || 'User'}</Text>
            <Text style={styles.stars}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</Text>
          </View>
          {!!r.text && <Text style={styles.reviewText}>{r.text}</Text>}
          {!!r.createdAt && <Text style={styles.date}>{new Date(r.createdAt).toLocaleDateString('en-NG')}</Text>}
        </View>
      ))}
      {reviews.length === 0 && <Text style={styles.hint}>No reviews yet.</Text>}

      {canReview && !showForm && (
        <Pressable style={styles.btn} onPress={() => (token ? setShowForm(true) : onNeedAuth())}>
          <Text style={styles.btnText}>Rate this seller</Text>
        </Pressable>
      )}
      {showForm && (
        <View style={styles.form}>
          <View style={styles.starRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setRating(n)} hitSlop={6}>
                <Text style={[styles.starPick, rating >= n && styles.starPickOn]}>★</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, styles.textarea]}
            multiline
            placeholder="Share your experience (optional)"
            placeholderTextColor={colors.faint}
            value={text}
            onChangeText={setText}
            maxLength={1000}
          />
          <View style={styles.formRow}>
            <Pressable style={styles.cancel} onPress={() => setShowForm(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.btn, { flex: 1 }, busy && styles.disabled]} disabled={busy} onPress={submit}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Submit review</Text>}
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
  reviewRow: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  reviewHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewer: { fontSize: 14, fontWeight: '600', color: colors.ink },
  stars: { fontSize: 13, color: '#f59e0b' },
  reviewText: { fontSize: 14, color: colors.body, marginTop: 4 },
  date: { fontSize: 12, color: colors.faint, marginTop: 4 },
  hint: { fontSize: 13, color: colors.muted },
  btn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', marginTop: 10 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  disabled: { opacity: 0.6 },
  form: { marginTop: 10, gap: 10 },
  starRow: { flexDirection: 'row', gap: 10 },
  starPick: { fontSize: 30, color: colors.line },
  starPickOn: { color: '#f59e0b' },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
  textarea: { minHeight: 70, textAlignVertical: 'top' },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cancel: { paddingHorizontal: 14, paddingVertical: 12 },
  cancelText: { color: colors.muted, fontWeight: '600' },
});
