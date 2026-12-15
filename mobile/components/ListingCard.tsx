import { View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { HeartButton } from './HeartButton';
import { colors, radius, shadow } from '../lib/theme';
import { formatBedsBaths, formatLocation, formatPrice, listingTypeBadge } from '../lib/format';
import { getListingCardImage, listingHasVideoMedia } from '../lib/listing-media';
import type { ListingCardItem } from '../lib/types';

type Props = {
  item: ListingCardItem;
  compact?: boolean;
};

export function ListingCard({ item, compact }: Props) {
  const router = useRouter();
  const image = getListingCardImage(item.images, item.videos);
  const hasVideo = listingHasVideoMedia(item.images, item.videos);
  const loc = formatLocation(item.location);
  const specs = formatBedsBaths(item);

  return (
    <Pressable
      style={[styles.card, compact && styles.cardCompact, shadow.card]}
      onPress={() => router.push({ pathname: '/listings/[id]', params: { id: item._id } })}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      <View style={[styles.imageWrap, compact && styles.imageWrapCompact]}>
        {image ? (
          <Image source={{ uri: image }} style={styles.image} />
        ) : (
          <View style={[styles.image, styles.placeholder]}>
            <Ionicons name="home-outline" size={36} color={colors.faint} />
          </View>
        )}
        {hasVideo ? (
          <View style={styles.videoBadge}>
            <Ionicons name="play" size={11} color="#fff" />
            <Text style={styles.videoBadgeText}>Video</Text>
          </View>
        ) : null}
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{listingTypeBadge(item.listingType)}</Text>
        </View>
        {item.isBoosted ? (
          <View style={styles.boost}>
            <Text style={styles.boostText}>Sponsored</Text>
          </View>
        ) : null}
        <View style={styles.heart}>
          <HeartButton listingId={item._id} />
        </View>
      </View>
      <View style={styles.body}>
        <Text style={styles.price}>
          {formatPrice(item.price, item.listingType === 'rent' ? item.rentPeriod : undefined)}
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        {specs ? <Text style={styles.specs}>{specs}</Text> : null}
        {loc ? (
          <View style={styles.locRow}>
            <Ionicons name="location-outline" size={14} color={colors.muted} />
            <Text style={styles.loc} numberOfLines={1}>
              {loc}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 16,
  },
  cardCompact: { width: 260, marginBottom: 0, marginRight: 14 },
  imageWrap: { width: '100%', height: 200, backgroundColor: colors.line },
  imageWrapCompact: { height: 150 },
  videoBadge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  videoBadgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  image: { width: '100%', height: '100%' },
  placeholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#e2e8f0' },
  badge: {
    position: 'absolute',
    left: 12,
    top: 12,
    backgroundColor: 'rgba(15,23,42,0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  boost: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    backgroundColor: '#d97706',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  boostText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  heart: { position: 'absolute', right: 10, top: 10 },
  body: { padding: 14 },
  price: { fontSize: 18, fontWeight: '800', color: colors.primary },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink, marginTop: 4, lineHeight: 20 },
  specs: { fontSize: 13, color: colors.muted, marginTop: 6, fontWeight: '500' },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  loc: { flex: 1, fontSize: 13, color: colors.muted },
});
