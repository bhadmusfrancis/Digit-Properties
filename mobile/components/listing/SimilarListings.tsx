import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { apiFetch } from '../../lib/api';
import { ListingCard } from '../ListingCard';
import type { ListingCardItem } from '../../lib/types';
import { colors, radius } from '../../lib/theme';

export function SimilarListings({ listingId }: { listingId: string }) {
  const [items, setItems] = useState<ListingCardItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    apiFetch(`listings/${listingId}/similar`, { params: { limit: '6' } })
      .then((r) => r.json())
      .then((d) => setItems(Array.isArray(d?.listings) ? d.listings : Array.isArray(d) ? d : []))
      .catch(() => setItems([]))
      .finally(() => setLoaded(true));
  }, [listingId]);

  if (!loaded || items.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.section}>Similar properties</Text>
      {items.map((l) => (
        <ListingCard key={l._id} item={l} compact />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 20 },
  section: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 10, marginHorizontal: 16 },
});
