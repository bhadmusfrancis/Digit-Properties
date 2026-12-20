import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, ActivityIndicator, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useAppSafeArea } from '../../../lib/safe-area';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { getApiUrl } from '../../../lib/api';
import { colors, radius, shadow } from '../../../lib/theme';
import { FESTIVE_ENABLED, festiveColors, festiveGreeting } from '../../../lib/festive';
import { FestiveSparkles } from '../../../components/festive/FestiveSparkles';
import { FestiveLights } from '../../../components/festive/FestiveLights';
import { greetingForNow } from '../../../lib/format';
import { SearchBar } from '../../../components/SearchBar';
import { FilterPills } from '../../../components/FilterPills';
import { ListingCard } from '../../../components/ListingCard';
import { ListingCardSkeleton } from '../../../components/ListingCardSkeleton';
import { EmptyState } from '../../../components/EmptyState';
import { AppImage } from '../../../components/AppImage';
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

type NearLocation = { suburb?: string; city?: string; state?: string };

const PAGE_LIMIT = 12;

export default function HomeScreen() {
  const { top: insetTop } = useAppSafeArea();
  const router = useRouter();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [listingType, setListingType] = useState('all');
  const [featured, setFeatured] = useState<ListingCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [nonce, setNonce] = useState(0);
  const [posts, setPosts] = useState<TrendItem[]>([]);
  const [nearLoc, setNearLoc] = useState<NearLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [locDenied, setLocDenied] = useState(false);
  const nearRef = useRef<NearLocation | null>(null);
  const loadReq = useRef(0);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'replace' | 'append', loc: NearLocation | null) => {
      const reqId = ++loadReq.current;
      const params: Record<string, string> = { page: String(targetPage), limit: String(PAGE_LIMIT) };
      if (listingType !== 'all') params.listingType = listingType;
      if (loc && (loc.suburb || loc.city || loc.state)) {
        params.sort = 'closest';
        if (loc.suburb) params.nearSuburb = loc.suburb;
        if (loc.city) params.nearCity = loc.city;
        if (loc.state) params.nearState = loc.state;
      }
      if (mode === 'append') setLoadingMore(true);
      else if (mode === 'replace') setLoading(true);
      try {
        const r = await fetch(getApiUrl('listings', params));
        const d = await r.json();
        if (reqId !== loadReq.current) return;
        const items: ListingCardItem[] = d.listings || [];
        const p = d.pagination || {};
        setFeatured((prev) => (mode === 'append' ? [...prev, ...items] : items));
        setPage(p.page || targetPage);
        setPages(p.pages || 1);
      } catch {
        if (reqId === loadReq.current && mode === 'replace') setFeatured([]);
      } finally {
        if (reqId === loadReq.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [listingType]
  );

  const refresh = useCallback(() => {
    setRefreshing(true);
    setNonce((n) => n + 1);
    loadPage(1, 'replace', nearRef.current);
    fetch(getApiUrl('trends', { limit: '6' }))
      .then((r) => r.json())
      .then((d) => setPosts(d.posts || []))
      .catch(() => setPosts([]));
  }, [loadPage]);

  const loadMore = useCallback(() => {
    if (loadingMore || page >= pages) return;
    loadPage(page + 1, 'append', nearRef.current);
  }, [loadingMore, page, pages, loadPage]);

  // Ask for location once; reverse-geocode coords into suburb/city/state via
  // the app's geocode endpoint, then bias the feed (same near* params as web).
  // Every async step is bounded — a jammed location provider (e.g. stalled
  // Play services) must never leave the feed stuck on "Finding homes near you".
  const mounted = useRef(true);
  useEffect(() => () => {
    mounted.current = false;
  }, []);

  const detectLocation = useCallback(async () => {
    const timeout = <T,>(p: Promise<T>, ms: number) =>
      Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        if (mounted.current) setLocDenied(true);
        return;
      }
      setLocating(true);
      setLocDenied(false);
      // Last-known is instant and usually close enough for suburb-level bias.
      let pos = await timeout(Location.getLastKnownPositionAsync(), 5000).catch(() => null);
      if (!pos) {
        pos = await timeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          10000
        );
      }
      const r = await timeout(
        fetch(
          getApiUrl('geocode', { lat: String(pos.coords.latitude), lon: String(pos.coords.longitude) })
        ),
        8000
      );
      const d = await r.json();
      const loc: NearLocation | null =
        d && (d.city || d.state || d.suburb)
          ? { suburb: d.suburb, city: d.city, state: d.state }
          : null;
      if (!mounted.current) return;
      nearRef.current = loc;
      setNearLoc(loc);
    } catch {
      if (mounted.current) setLocDenied(true);
    } finally {
      if (mounted.current) setLocating(false);
    }
  }, []);

  useEffect(() => {
    void detectLocation();
  }, [detectLocation]);

  // "Tap to enable location" actually re-requests permission — if Android
  // won't show the prompt again, send the user to app settings instead.
  const enableLocation = useCallback(async () => {
    const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      await detectLocation();
      if (mounted.current && nearRef.current) loadPage(1, 'replace', nearRef.current);
    } else if (mounted.current) {
      setLocDenied(true);
      if (!canAskAgain) Linking.openSettings().catch(() => {});
    }
  }, [detectLocation, loadPage]);

  // Load once location resolution settles (or is skipped) — the first feed
  // fetch waits for the geocode so "near you" ordering applies from the start.
  const locReady = !locating || nearLoc !== null || locDenied;
  useEffect(() => {
    if (locReady && page === 1 && featured.length === 0 && !refreshing) {
      loadPage(1, 'replace', nearRef.current);
    }
  }, [locReady, page, featured.length, refreshing, loadPage]);

  // Type pill changes reload page 1 with the current near-location bias.
  const firstType = useRef(true);
  useEffect(() => {
    if (firstType.current) {
      firstType.current = false;
      return;
    }
    setPage(1);
    setFeatured([]);
    loadPage(1, 'replace', nearRef.current);
  }, [listingType, loadPage]);

  const reloadWith = useCallback(
    (loc: NearLocation | null) => {
      nearRef.current = loc;
      setNearLoc(loc);
      setPage(1);
      setFeatured([]);
      loadPage(1, 'replace', loc);
    },
    [loadPage]
  );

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
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
      }
      onMomentumScrollEnd={(e) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 600) loadMore();
      }}
    >
      <View style={[styles.top, FESTIVE_ENABLED && styles.topFestive]}>
        {FESTIVE_ENABLED ? <FestiveSparkles /> : null}
        <View style={styles.brandRow}>
          <View>
            <Text style={[styles.hello, FESTIVE_ENABLED && styles.helloFestive]}>
              {FESTIVE_ENABLED ? festiveGreeting(user?.name) : greetingForNow(user?.name)}
            </Text>
            <Text style={[styles.brand, FESTIVE_ENABLED && styles.brandFestive]}>Find a home in Nigeria</Text>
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
        {FESTIVE_ENABLED ? (
          <View style={styles.festivePill}>
            <Ionicons name="snow" size={13} color={festiveColors.goldSoft} />
            <Text style={styles.festivePillText}>Season&apos;s Greetings · Merry Christmas &amp; Happy New Year</Text>
            <Ionicons name="gift" size={13} color={festiveColors.gold} />
          </View>
        ) : null}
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

      <FestiveLights bulbs={26} />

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

      {locating ? (
        <View style={styles.nearRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.nearText}>Finding homes near you…</Text>
        </View>
      ) : nearLoc ? (
        <View style={styles.nearRow}>
          <Ionicons name="navigate" size={14} color={colors.primary} />
          <Text style={styles.nearText} numberOfLines={1}>
            Near you · {[nearLoc.suburb, nearLoc.city, nearLoc.state].filter(Boolean).join(', ')}
          </Text>
          <Pressable onPress={() => reloadWith(null)} hitSlop={8} accessibilityLabel="Clear location filter">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        </View>
      ) : locDenied ? (
        <Pressable style={styles.nearRow} onPress={enableLocation} accessibilityLabel="Enable location">
          <Ionicons name="location-outline" size={14} color={colors.primary} />
          <Text style={styles.nearText}>Show homes near you — tap to enable location</Text>
        </Pressable>
      ) : null}

      <HomeFeaturedSlot nonce={nonce} />

      <View style={styles.sectionHead}>
        <View style={styles.sectionTitleRow}>
          {FESTIVE_ENABLED ? <Ionicons name="snow" size={15} color={festiveColors.crimson} /> : null}
          <Text style={styles.sectionTitle}>{nearLoc ? 'Homes near you' : 'Homes for you'}</Text>
        </View>
        <Pressable onPress={() => goSearch()}>
          <Text style={styles.viewAll}>See all</Text>
        </Pressable>
      </View>

      {loading && featured.length === 0 ? (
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
          {loadingMore ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
          ) : page < pages ? (
            <Pressable style={styles.seeAllBtn} onPress={loadMore}>
              <Text style={styles.seeAllBtnText}>Load more listings</Text>
              <Ionicons name="arrow-down" size={18} color="#fff" />
            </Pressable>
          ) : (
            <Pressable style={styles.seeAllBtn} onPress={() => goSearch()}>
              <Text style={styles.seeAllBtnText}>Browse all listings</Text>
              <Ionicons name="arrow-forward" size={18} color="#fff" />
            </Pressable>
          )}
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
                <AppImage uri={p.imageUrl} style={styles.trendImage} fallbackLabel={p.category} />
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
  topFestive: {
    backgroundColor: festiveColors.nightGreen,
    paddingTop: 8,
    paddingBottom: 22,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
  },
  helloFestive: { color: festiveColors.mint },
  brandFestive: { color: '#fff' },
  festivePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    marginBottom: 14,
  },
  festivePillText: { color: festiveColors.goldSoft, fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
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
  nearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
  },
  nearText: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.primaryDark },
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
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
