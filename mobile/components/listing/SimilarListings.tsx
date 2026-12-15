import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from 'react-native';
import { apiFetch } from '../../lib/api';
import { ListingCard } from '../ListingCard';
import type { ListingCardItem } from '../../lib/types';
import { colors } from '../../lib/theme';

const PAGE_SIZE = 12;
/** Infinite scroll only until this many similar listings; then require "Load more". */
const AUTO_LOAD_LIMIT = 60;

export function SimilarListings({ listingId }: { listingId: string }) {
  const [items, setItems] = useState<ListingCardItem[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);

  const loadMore = useCallback(
    async (initial = false) => {
      if (loadingRef.current || (!hasMore && !initial)) return;
      loadingRef.current = true;
      if (!initial) setLoadingMore(true);
      try {
        const skip = initial ? 0 : items.length;
        const res = await apiFetch(`listings/${listingId}/similar`, {
          params: { skip: String(skip), limit: String(PAGE_SIZE) },
        });
        const d = await res.json();
        const next: ListingCardItem[] = Array.isArray(d?.listings) ? d.listings : Array.isArray(d) ? d : [];
        setItems((prev) => (initial ? next : [...prev, ...next]));
        setHasMore(d?.hasMore !== undefined ? Boolean(d.hasMore) : next.length >= PAGE_SIZE);
      } catch {
        if (initial) setItems([]);
        else setHasMore(false);
      } finally {
        loadingRef.current = false;
        setLoadingMore(false);
        setLoaded(true);
      }
    },
    [listingId, hasMore, items.length]
  );

  useEffect(() => {
    loadMore(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId]);

  if (!loaded) return null;
  if (items.length === 0) return null;

  const shouldAutoLoad = items.length < AUTO_LOAD_LIMIT;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={styles.section}>Similar properties</Text>
        <Text style={styles.sub}>Same property type · with photos or videos · closest first</Text>
      </View>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(l) => l._id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        renderItem={({ item }) => <ListingCard item={item} compact />}
        onEndReached={() => {
          if (shouldAutoLoad) loadMore();
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : hasMore && !shouldAutoLoad ? (
            <Pressable style={styles.loadMore} onPress={() => loadMore()}>
              <Text style={styles.loadMoreText}>Load more</Text>
            </Pressable>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 20 },
  head: { marginHorizontal: 16, marginBottom: 12 },
  section: { fontSize: 16, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12, color: colors.faint, marginTop: 3 },
  row: { paddingHorizontal: 16, paddingBottom: 4 },
  footer: { alignSelf: 'center', marginHorizontal: 20 },
  loadMore: {
    alignSelf: 'center',
    marginLeft: 8,
    marginRight: 24,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    justifyContent: 'center',
  },
  loadMoreText: { color: colors.primaryDark, fontSize: 14, fontWeight: '700' },
});
