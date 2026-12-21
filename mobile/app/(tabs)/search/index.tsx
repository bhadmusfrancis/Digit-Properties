import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppSafeArea } from '../../../lib/safe-area';
import { getApiUrl } from '../../../lib/api';
import { colors } from '../../../lib/theme';
import { SearchBar } from '../../../components/SearchBar';
import { FilterPills } from '../../../components/FilterPills';
import { ListingCard } from '../../../components/ListingCard';
import { BackToTop } from '../../../components/BackToTop';
import { ListingCardSkeleton } from '../../../components/ListingCardSkeleton';
import { EmptyState } from '../../../components/EmptyState';
import type { ListingCardItem } from '../../../lib/types';

const TYPE_PILLS = [
  { id: 'all', label: 'All' },
  { id: 'sale', label: 'Buy' },
  { id: 'rent', label: 'Rent' },
  { id: 'joint_venture', label: 'JV' },
];

export default function SearchScreen() {
  const { top: insetTop } = useAppSafeArea();
  const router = useRouter();
  // `state` is a reserved param in React Navigation — routes pass it as `st`.
  const params = useLocalSearchParams<{ listingType?: string; q?: string; st?: string; state?: string }>();
  const paramSt = typeof params.st === 'string' ? params.st : typeof params.state === 'string' ? params.state : '';
  const [q, setQ] = useState(typeof params.q === 'string' ? params.q : '');
  const [submitted, setSubmitted] = useState(typeof params.q === 'string' ? params.q : '');
  const [listingType, setListingType] = useState(
    params.listingType === 'sale' || params.listingType === 'rent' || params.listingType === 'joint_venture'
      ? params.listingType
      : 'all'
  );
  const [stateFilter, setStateFilter] = useState(paramSt);
  const [listings, setListings] = useState<ListingCardItem[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const listRef = useRef<FlatList>(null);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    // Navigation is authoritative — clear filters when the new URL omits them,
    // otherwise e.g. "See all" after a city tag keeps the stale state filter.
    const nextQ = typeof params.q === 'string' ? params.q : '';
    setQ(nextQ);
    setSubmitted(nextQ);
    setListingType(
      params.listingType === 'sale' || params.listingType === 'rent' || params.listingType === 'joint_venture'
        ? params.listingType
        : 'all'
    );
    setStateFilter(paramSt);
  }, [params.q, params.listingType, paramSt]);

  const fetchPage = useCallback(
    async (nextPage: number, replace: boolean) => {
      const query: Record<string, string> = { limit: '12', page: String(nextPage) };
      if (listingType !== 'all') query.listingType = listingType;
      if (submitted.trim()) query.q = submitted.trim();
      if (stateFilter) query.state = stateFilter;
      const res = await fetch(getApiUrl('listings', query));
      const data = await res.json();
      const rows: ListingCardItem[] = data.listings || [];
      const pag = data.pagination || { page: nextPage, pages: 1, total: rows.length };
      setPages(pag.pages || 1);
      setTotal(pag.total || rows.length);
      setPage(nextPage);
      setListings((prev) => (replace ? rows : [...prev, ...rows]));
    },
    [listingType, submitted, stateFilter]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPage(1, true)
      .catch(() => {
        if (!cancelled) setListings([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPage]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchPage(1, true);
    } finally {
      setRefreshing(false);
    }
  };

  const onEnd = () => {
    if (loading || loadingMore || page >= pages) return;
    setLoadingMore(true);
    fetchPage(page + 1, false).finally(() => setLoadingMore(false));
  };

  return (
    <View style={[styles.flex, { paddingTop: insetTop + 8 }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Search</Text>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/dashboard/alerts',
                params: {
                  ...(q.trim() ? { q: q.trim() } : {}),
                  ...(listingType !== 'all' ? { listingType } : {}),
                  ...(stateFilter ? { st: stateFilter } : {}),
                },
              })
            }
            accessibilityLabel="Save this search as an alert"
          >
            <Ionicons name="notifications-outline" size={22} color={colors.primary} />
          </Pressable>
        </View>
        <SearchBar
          value={q}
          onChangeText={setQ}
          onSubmit={() => setSubmitted(q)}
        />
        <View style={{ marginTop: 12 }}>
          <FilterPills
            pills={TYPE_PILLS}
            activeId={listingType}
            onChange={(id) => setListingType(id)}
          />
        </View>
        {stateFilter ? (
          <Text style={styles.meta} onPress={() => setStateFilter('')}>
            {stateFilter} · tap to clear
          </Text>
        ) : null}
      </View>
      {loading && listings.length === 0 ? (
        <View style={styles.pad}>
          <ListingCardSkeleton />
          <ListingCardSkeleton />
          <ListingCardSkeleton />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={listings}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => <ListingCard item={item} />}
          contentContainerStyle={styles.list}
          onScroll={(e) => setShowTop(e.nativeEvent.contentOffset.y > 900)}
          scrollEventThrottle={120}
          onEndReached={onEnd}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            <EmptyState
              icon="search-outline"
              title="No matches"
              message="Try another city, or list a property if you have one to sell or rent."
              actionLabel="List a property"
              onAction={() => router.push('/listings/new')}
            />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} /> : null
          }
        />
      )}
      <BackToTop
        visible={showTop}
        bottom={100}
        onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  meta: { fontSize: 13, color: colors.muted, marginTop: 10, fontWeight: '500' },
  pad: { paddingHorizontal: 20 },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
});
