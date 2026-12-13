import { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppSafeArea } from '../../../lib/safe-area';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { getApiUrl } from '../../../lib/api';
import { colors, radius, shadow } from '../../../lib/theme';
import { greetingForNow } from '../../../lib/format';
import { SearchBar } from '../../../components/SearchBar';
import { FilterPills } from '../../../components/FilterPills';
import { ListingCard } from '../../../components/ListingCard';
import { ListingCardSkeleton } from '../../../components/ListingCardSkeleton';
import { EmptyState } from '../../../components/EmptyState';
import { HomeFeaturedSlot } from '../../../components/HomeFeaturedSlot';
import type { ListingCardItem } from '../../../lib/types';

type TrendItem = { _id: string; title: string; slug: string; excerpt: string; category: string; imageUrl?: string };

const TYPE_PILLS = [
  { id: 'all', label: 'All' },
  { id: 'sale', label: 'Buy' },
  { id: 'rent', label: 'Rent' },
  { id: 'joint_venture', label: 'JV' },
];

const CITIES = [
  { label: 'Lagos', state: 'Lagos' },
  { label: 'Abuja', state: 'FCT' },
  { label: 'Port Harcourt', state: 'Rivers' },
  { label: 'Ibadan', state: 'Oyo' },
  { label: 'Kano', state: 'Kano' },
  { label: 'Enugu', state: 'Enugu' },
];

export default function ExploreScreen() {
  const { top: insetTop } = useAppSafeArea();
  const router = useRouter();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [listingType, setListingType] = useState('all');
  const [featured, setFeatured] = useState<ListingCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<TrendItem[]>([]);

  const load = useCallback(() => {
    const params: Record<string, string> = { limit: '10' };
    if (listingType !== 'all') params.listingType = listingType;
    setLoading(true);
    fetch(getApiUrl('listings', params))
      .then((r) => r.json())
      .then((d) => setFeatured(d.listings || []))
      .catch(() => setFeatured([]))
      .finally(() => setLoading(false));
  }, [listingType]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch(getApiUrl('trends', { limit: '6' }))
      .then((r) => r.json())
      .then((d) => setPosts(d.posts || []))
      .catch(() => setPosts([]));
  }, []);

  const goSearch = (extra?: Record<string, string>) => {
    router.push({
      pathname: '/(tabs)/search',
      params: {
        ...(listingType !== 'all' ? { listingType } : {}),
        ...(q.trim() ? { q: q.trim() } : {}),
        ...extra,
      },
    });
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={{ paddingTop: insetTop + 8, paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.top}>
        <View style={styles.brandRow}>
          <View>
            <Text style={styles.hello}>{greetingForNow(user?.name)}</Text>
            <Text style={styles.brand}>Find a home in Nigeria</Text>
          </View>
          <Pressable
            style={styles.avatar}
            onPress={() => router.push('/(tabs)/profile')}
            accessibilityLabel="Account"
          >
            {user?.name ? (
              <Text style={styles.avatarText}>{user.name[0].toUpperCase()}</Text>
            ) : (
              <Ionicons name="person-outline" size={20} color={colors.primary} />
            )}
          </Pressable>
        </View>
        <SearchBar
          value={q}
          onChangeText={setQ}
          onSubmit={() => goSearch()}
          placeholder="Lagos, Lekki, 3-bed apartment…"
        />
        <View style={{ marginTop: 14 }}>
          <FilterPills pills={TYPE_PILLS} activeId={listingType} onChange={setListingType} />
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cities}
      >
        {CITIES.map((c) => (
          <Pressable key={c.label} style={styles.city} onPress={() => goSearch({ state: c.state })}>
            <Ionicons name="location" size={16} color={colors.primary} />
            <Text style={styles.cityText}>{c.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <HomeFeaturedSlot />

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Homes for you</Text>
        <Pressable onPress={() => goSearch()}>
          <Text style={styles.viewAll}>See all</Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.pad}>
          <ListingCardSkeleton />
          <ListingCardSkeleton />
        </View>
      ) : featured.length === 0 ? (
        <EmptyState
          title="No listings yet"
          message="Be the first to list a property for sale or rent."
          actionLabel="List a property"
          onAction={() => router.push('/listings/new')}
        />
      ) : (
        <View style={styles.pad}>
          {featured.map((item) => (
            <ListingCard key={item._id} item={item} />
          ))}
          <Pressable style={styles.seeAllBtn} onPress={() => goSearch()}>
            <Text style={styles.seeAllBtnText}>Browse all listings</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </Pressable>
        </View>
      )}

      {posts.length > 0 ? (
        <View>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Market trends</Text>
            <Pressable onPress={() => router.push('/trends')}>
              <Text style={styles.viewAll}>See all</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.trendRow}
          >
            {posts.map((p) => (
              <Pressable
                key={p._id}
                style={[styles.trendCard, shadow.card]}
                onPress={() => router.push({ pathname: '/trends/[slug]', params: { slug: p.slug } })}
              >
                {p.imageUrl ? (
                  <Image source={{ uri: p.imageUrl }} style={styles.trendImage} />
                ) : (
                  <View style={[styles.trendImage, { backgroundColor: colors.line }]} />
                )}
                <View style={{ padding: 12 }}>
                  <Text style={styles.trendCat}>{p.category}</Text>
                  <Text style={styles.trendTitle} numberOfLines={2}>
                    {p.title}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: 20, paddingBottom: 8 },
  brandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  hello: { fontSize: 14, color: colors.muted, fontWeight: '500' },
  brand: { fontSize: 24, fontWeight: '800', color: colors.ink, marginTop: 2, letterSpacing: -0.4 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.primaryDark, fontWeight: '800', fontSize: 16 },
  cities: { paddingHorizontal: 20, gap: 8, paddingVertical: 12 },
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
  },
  cityText: { fontWeight: '600', color: colors.ink, fontSize: 14 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  viewAll: { fontSize: 14, fontWeight: '600', color: colors.primary },
  pad: { paddingHorizontal: 20 },
  seeAllBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 8,
  },
  seeAllBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  trendRow: { paddingHorizontal: 20, paddingBottom: 8 },
  trendCard: {
    width: 240,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    overflow: 'hidden',
    marginRight: 12,
  },
  trendImage: { width: '100%', height: 120 },
  trendCat: { fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' },
  trendTitle: { fontSize: 15, fontWeight: '600', color: colors.ink, marginTop: 4 },
});
