import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Image, Dimensions } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { apiFetch } from '../lib/api';
import { colors, radius, shadow } from '../lib/theme';
import { formatLocation, formatPrice, listingTypeBadge, formatBedsBaths } from '../lib/format';
import { formatPropertyTypeLabel } from '../lib/constants';
import { getListingCardImage, listingHasVideoMedia } from '../lib/listing-media';
import type { ListingCardItem } from '../lib/types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = SCREEN_WIDTH - 40;

type SlotResponse = {
  type?: 'listing' | 'ad' | 'adsense' | 'adsterra' | null;
  listing?: (ListingCardItem & {
    description?: string;
    toilets?: number;
    propertyTypes?: string[];
  }) | null;
  ad?: { _id: string; media: { url: string; type: string }; targetUrl: string } | null;
};

function SponsoredOverlay() {
  return (
    <View style={styles.sponsored}>
      <Text style={styles.sponsoredText}>Sponsored</Text>
    </View>
  );
}

export function HomeFeaturedSlot({ placement = 'home_featured' }: { placement?: string }) {
  const router = useRouter();
  const [slot, setSlot] = useState<SlotResponse | null>(null);

  useEffect(() => {
    apiFetch('ads/slot', { params: { placement, _t: String(Date.now()) } })
      .then((r) => r.json())
      .then((d) => setSlot(d))
      .catch(() => setSlot(null));
  }, [placement]);

  if (!slot?.type) return null;

  if (slot.type === 'listing' && slot.listing) {
    const l = slot.listing;
    const image = getListingCardImage(l.images, l.videos);
    const hasVideo = listingHasVideoMedia(l.images, l.videos);
    const specs = formatBedsBaths(l);
    const loc = formatLocation(l.location);
    const desc = (l.description ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const typeBadge = `${listingTypeBadge(l.listingType)}${l.listingType === 'rent' && l.rentPeriod ? ` / ${l.rentPeriod}` : ''}`;

    return (
      <View style={styles.wrap}>
        <Pressable
          style={[styles.card, shadow.card]}
          onPress={() => router.push({ pathname: '/listings/[id]', params: { id: l._id } })}
          accessibilityRole="button"
          accessibilityLabel={l.title}
        >
          <View style={styles.heroWrap}>
            {image ? (
              <Image source={{ uri: image }} style={styles.hero} />
            ) : (
              <View style={[styles.hero, styles.heroPlaceholder]}>
                <Ionicons name="home-outline" size={40} color={colors.faint} />
              </View>
            )}
            <SponsoredOverlay />
            <View style={styles.typeBadge}>
              <Text style={styles.typeBadgeText}>{typeBadge}</Text>
            </View>
            {hasVideo ? (
              <View style={styles.videoBadge}>
                <Ionicons name="play" size={11} color="#fff" />
                <Text style={styles.videoBadgeText}>Video</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={2}>{l.title}</Text>
            <Text style={styles.price}>
              {formatPrice(l.price, l.listingType === 'rent' ? l.rentPeriod : undefined)}
            </Text>
            {loc ? <Text style={styles.loc} numberOfLines={1}>{loc}</Text> : null}
            {desc ? <Text style={styles.desc} numberOfLines={2}>{desc}</Text> : null}
            <View style={styles.specsRow}>
              {specs ? <Text style={styles.spec}>{specs}</Text> : null}
              {l.toilets ? <Text style={styles.spec}>{l.toilets} toilets</Text> : null}
              {l.area ? <Text style={styles.spec}>{l.area} sqm</Text> : null}
              {l.propertyType ? <Text style={styles.spec} numberOfLines={1}>{formatPropertyTypeLabel(l.propertyType)}</Text> : null}
            </View>
            <View style={styles.cta}>
              <Text style={styles.ctaText}>View property →</Text>
            </View>
          </View>
        </Pressable>
      </View>
    );
  }

  if (slot.type === 'ad' && slot.ad?.media?.url) {
    const open = () => {
      const url = slot.ad!.targetUrl;
      if (/^https?:\/\//i.test(url)) WebBrowser.openBrowserAsync(url);
    };
    return (
      <View style={styles.wrap}>
        <Pressable style={[styles.card, shadow.card]} onPress={open} accessibilityRole="button" accessibilityLabel="Sponsored">
          <View style={styles.adWrap}>
            {slot.ad.media.type === 'image' ? (
              <Image source={{ uri: slot.ad.media.url }} style={styles.adImage} resizeMode="cover" />
            ) : (
              <View style={[styles.adImage, styles.adVideo]}>
                <Ionicons name="play-circle" size={44} color="#fff" />
                <Text style={styles.adVideoText}>Tap to view</Text>
              </View>
            )}
            <SponsoredOverlay />
          </View>
        </Pressable>
      </View>
    );
  }

  // adsense / adsterra require a JS ad runtime — not renderable natively.
  return null;
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, marginTop: 16 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  heroWrap: { width: '100%', height: Math.round(CARD_WIDTH * 0.62), backgroundColor: colors.line },
  hero: { width: '100%', height: '100%' },
  heroPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#e2e8f0' },
  sponsored: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: 'rgba(0,0,0,0.3)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  sponsoredText: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  typeBadge: {
    position: 'absolute',
    right: 10,
    top: 10,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  typeBadgeText: { fontSize: 11, fontWeight: '700', color: colors.ink },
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
  body: { padding: 16 },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink, lineHeight: 23 },
  price: { fontSize: 19, fontWeight: '800', color: colors.primary, marginTop: 4 },
  loc: { fontSize: 13, color: colors.muted, marginTop: 4 },
  desc: { fontSize: 13, color: colors.body, lineHeight: 19, marginTop: 8 },
  specsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  spec: { fontSize: 13, color: colors.body },
  cta: { marginTop: 14, alignSelf: 'flex-start', backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.sm },
  ctaText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  adWrap: { width: '100%' },
  adImage: { width: '100%', height: 160, backgroundColor: colors.line },
  adVideo: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#0f172a' },
  adVideoText: { color: '#e2e8f0', fontSize: 13, fontWeight: '600', marginTop: 6 },
});
