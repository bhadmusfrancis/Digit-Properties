import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiFetch } from '../../lib/api';
import { ListingCard } from '../ListingCard';
import type { ListingCardItem } from '../../lib/types';
import { colors, radius } from '../../lib/theme';

const PAGE_SIZE = 12;
/** Auto-load only until this many similar listings; then require "Load more" (matches web). */
const AUTO_LOAD_LIMIT = 60;

export function SimilarListings({ listingId }: { listingId: string }) {
  const [items, setItems] = useState<ListingCardItem[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);

  const loadMore = useCallback(
    async (initial = false) => {
      if (loadingRef.current) return;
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
    [listingId, items.length]
  );

  useEffect(() => {
    loadMore(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId]);

  // Auto-load following pages until AUTO_LOAD_LIMIT, like the web's
  // IntersectionObserver-driven infinite list.
  useEffect(() => {
    if (loaded && hasMore && items.length > 0 && items.length < AUTO_LOAD_LIMIT) {
      loadMore();
    }
  }, [loaded, hasMore, items.length, loadMore]);

  if (!loaded) return null;
  if (items.length === 0) return null;

  const shouldAutoLoad = items.length < AUTO_LOAD_LIMIT;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.section}>Similar properties</Text>
          <Text style={styles.sub}>Same property type · with photos or videos · closest first</Text>
        </View>
        <View style={styles.countBadge}>
          <Ionicons name="albums-outline" size={13} color={colors.primaryDark} />
          <Text style={styles.countText}>{items.length}</Text>
        </View>
      </View>

      <View style={styles.list}>
        {items.map((l) => (
          <ListingCard key={l._id} item={l} />
        ))}
      </View>

      {loadingMore && shouldAutoLoad ? (
        <ActivityIndicator color={colors.primary} style={styles.footer} />
      ) : hasMore && !shouldAutoLoad ? (
        <Pressable style={styles.loadMore} onPress={() => loadMore()}>
          {loadingMore ? (
            <ActivityIndicator color={colors.primaryDark} />
          ) : (
            <Text style={styles.loadMoreText}>Load more similar properties</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 24 },
  head: {
    marginHorizontal: 16,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  section: { fontSize: 18, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  sub: { fontSize: 12, color: colors.faint, marginTop: 3 },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  countText: { color: colors.primaryDark, fontSize: 12, fontWeight: '700' },
  list: { paddingHorizontal: 16 },
  footer: { marginVertical: 14 },
  loadMore: {
    alignSelf: 'center',
    marginTop: 4,
    marginBottom: 8,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  loadMoreText: { color: colors.primaryDark, fontSize: 14, fontWeight: '700' },
});
