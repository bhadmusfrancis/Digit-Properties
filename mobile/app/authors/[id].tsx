import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Image,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { ListingCard } from '../../components/ListingCard';
import type { ListingCardItem } from '../../lib/types';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type Author = {
  _id: string;
  name?: string;
  image?: string;
  companyPosition?: string;
  isVerifiedAccount?: boolean;
};

type Review = {
  _id: string;
  rating: number;
  text?: string;
  createdAt?: string;
  reviewerId?: { name?: string; image?: string };
};

export default function AuthorScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token, user } = useAuth();
  const [author, setAuthor] = useState<Author | null>(null);
  const [listings, setListings] = useState<ListingCardItem[]>([]);
  const [totalListings, setTotalListings] = useState(0);
  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [stats, setStats] = useState<{ avgRating: number; totalReviews: number }>({ avgRating: 0, totalReviews: 0 });
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [aRes, rRes] = await Promise.all([
        apiFetch(`authors/${id}`),
        apiFetch('reviews', { params: { revieweeId: id } }),
      ]);
      const a = await aRes.json().catch(() => ({}));
      if (!aRes.ok) {
        setAuthor(null);
        return;
      }
      setAuthor(a.author);
      setListings(Array.isArray(a.listings) ? a.listings : []);
      setTotalListings(Number(a.totalListings ?? 0));
      setLikeCount(Number(a.likeCount ?? 0));
      setStats(a.reviewStats || { avgRating: 0, totalReviews: 0 });
      const r = await rRes.json().catch(() => ({}));
      setReviews(Array.isArray(r?.reviews) ? r.reviews : []);
      if (token) {
        const lRes = await apiFetch(`authors/${id}/like`, { token });
        const l = await lRes.json().catch(() => ({}));
        if (typeof l?.liked === 'boolean') setLiked(l.liked);
      }
    } catch {
      setAuthor(null);
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleLike = async () => {
    if (!token) return router.push('/auth/signin');
    const res = await apiFetch(`authors/${id}/like`, { method: 'POST', token });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setLiked(!!d.liked);
      setLikeCount(Number(d.likeCount ?? likeCount));
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Author" />
      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 40 }} />
      ) : !author ? (
        <View style={styles.center}>
          <Text style={styles.muted}>Author not found.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          <View style={styles.profileCard}>
            {author.image ? (
              <Image source={{ uri: author.image }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarInitial}>{(author.name || 'A')[0].toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{author.name || 'Author'}</Text>
                {author.isVerifiedAccount && <Text style={styles.verified}>✓ Verified</Text>}
              </View>
              {!!author.companyPosition && <Text style={styles.muted}>{author.companyPosition}</Text>}
              <Text style={styles.muted}>
                {totalListings} listing{totalListings === 1 ? '' : 's'}
                {stats.totalReviews > 0 ? ` · ★ ${stats.avgRating} (${stats.totalReviews})` : ''}
              </Text>
            </View>
          </View>

          {user?.id !== author._id && (
            <Pressable style={[styles.likeBtn, liked && styles.likeBtnActive]} onPress={toggleLike}>
              <Text style={[styles.likeText, liked && styles.likeTextActive]}>
                {liked ? '♥ Liked' : '♡ Like'} · {likeCount}
              </Text>
            </Pressable>
          )}

          <Text style={styles.sectionTitle}>Listings</Text>
          {listings.length === 0 ? (
            <Text style={styles.muted}>No active listings.</Text>
          ) : (
            listings.map((l) => <ListingCard key={l._id} item={l} />)
          )}

          <Text style={styles.sectionTitle}>Reviews</Text>
          {reviews.length === 0 ? (
            <Text style={styles.muted}>No reviews yet.</Text>
          ) : (
            reviews.map((r) => (
              <View key={r._id} style={styles.reviewCard}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewer}>{r.reviewerId?.name || 'User'}</Text>
                  <Text style={styles.stars}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</Text>
                </View>
                {!!r.text && <Text style={styles.reviewText}>{r.text}</Text>}
                {!!r.createdAt && (
                  <Text style={styles.reviewDate}>{new Date(r.createdAt).toLocaleDateString('en-NG')}</Text>
                )}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#e2e8f0' },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#e2e8f0' },
  avatarPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: TEAL },
  avatarInitial: { fontSize: 26, fontWeight: '700', color: '#fff' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontSize: 19, fontWeight: '700', color: '#0f172a' },
  verified: { fontSize: 12, fontWeight: '700', color: TEAL },
  muted: { fontSize: 13, color: '#64748b', marginTop: 3 },
  likeBtn: { marginTop: 12, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 999, paddingVertical: 10, alignItems: 'center', backgroundColor: '#fff' },
  likeBtnActive: { borderColor: TEAL, backgroundColor: '#f0fdfa' },
  likeText: { fontSize: 15, fontWeight: '600', color: '#475569' },
  likeTextActive: { color: TEAL },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 24, marginBottom: 10 },
  reviewCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  reviewHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewer: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  stars: { fontSize: 13, color: '#f59e0b' },
  reviewText: { fontSize: 14, color: '#334155', marginTop: 6 },
  reviewDate: { fontSize: 12, color: '#94a3b8', marginTop: 6 },
});
