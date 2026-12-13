import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Image } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { apiFetch } from '../lib/api';
import { ListingCard } from './ListingCard';
import { colors, radius } from '../lib/theme';
import type { ListingCardItem } from '../lib/types';

type SlotResponse = {
  type?: 'listing' | 'ad' | 'adsense' | 'adsterra' | null;
  listing?: ListingCardItem | null;
  ad?: { _id: string; media: { url: string; type: string }; targetUrl: string } | null;
};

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
    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>Sponsored</Text>
        <ListingCard item={slot.listing} compact />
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
        <Text style={styles.label}>Sponsored</Text>
        <Pressable onPress={open}>
          {slot.ad.media.type === 'image' ? (
            <Image source={{ uri: slot.ad.media.url }} style={styles.banner} />
          ) : (
            <View style={[styles.banner, styles.bannerVideo]}>
              <Text style={styles.bannerVideoText}>▶ Tap to view</Text>
            </View>
          )}
        </Pressable>
      </View>
    );
  }

  // adsense / adsterra require a JS ad runtime — not renderable natively.
  return null;
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, marginTop: 12 },
  label: { fontSize: 11, fontWeight: '700', color: colors.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 },
  banner: { width: '100%', height: 140, borderRadius: radius.md, backgroundColor: colors.line },
  bannerVideo: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#0f172a' },
  bannerVideoText: { color: '#fff', fontWeight: '600' },
});
