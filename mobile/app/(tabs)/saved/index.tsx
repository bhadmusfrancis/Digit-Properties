import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppSafeArea } from '../../../lib/safe-area';
import { useAuth } from '../../../contexts/AuthContext';
import { getApiUrl } from '../../../lib/api';
import { colors } from '../../../lib/theme';
import { ListingCard } from '../../../components/ListingCard';
import { ListingCardSkeleton } from '../../../components/ListingCardSkeleton';
import { EmptyState } from '../../../components/EmptyState';
import type { ListingCardItem } from '../../../lib/types';

export default function SavedScreen() {
  const { top: insetTop } = useAppSafeArea();
  const router = useRouter();
  const { token } = useAuth();
  const [listings, setListings] = useState<ListingCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) {
      setListings([]);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(getApiUrl('saved'), { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      const rows = Array.isArray(data) ? data.filter((x: unknown) => x && typeof x === 'object' && '_id' in (x as object)) : [];
      setListings(rows);
    } catch {
      setListings([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  if (!token) {
    return (
      <View style={[styles.flex, { paddingTop: insetTop + 24 }]}>
        <Text style={[styles.title, { paddingHorizontal: 20 }]}>Saved</Text>
        <EmptyState
          icon="heart-outline"
          title="Save homes you love"
          message="Tap the heart on any listing to keep it here. Sign in to sync across devices."
          actionLabel="Sign in"
          onAction={() => router.push('/auth/signin')}
        />
      </View>
    );
  }

  return (
    <View style={[styles.flex, { paddingTop: insetTop + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Saved</Text>
        <Text style={styles.sub}>{loading ? ' ' : `${listings.length} home${listings.length === 1 ? '' : 's'}`}</Text>
      </View>
      {loading ? (
        <View style={styles.pad}>
          <ListingCardSkeleton />
          <ListingCardSkeleton />
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => <ListingCard item={item} />}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="heart-outline"
              title="Nothing saved yet"
              message="When you tap the heart on a listing, it will show up here."
              actionLabel="Explore homes"
              onAction={() => router.push('/(tabs)/search')}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingBottom: 8 },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  sub: { fontSize: 14, color: colors.muted, marginTop: 4, fontWeight: '500' },
  pad: { paddingHorizontal: 20 },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
});
