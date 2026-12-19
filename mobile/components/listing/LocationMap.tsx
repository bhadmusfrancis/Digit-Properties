import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Linking, ActivityIndicator, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../../lib/theme';
import { TextPicture } from '../TextPicture';
import { getApiUrl } from '../../lib/api';

// Renders a map tile image + marker — pure JS, no native module or API key
// required, so it works on every build (unlike MapView, which needs a native
// Google Maps key baked into the manifest at build time).
const ZOOM = 15;
const MAP_HEIGHT = 180;

// tile.openstreetmap.org returns 403 for React Native's default image UA, so
// CARTO's app-friendly basemap is primary; OSM with a proper UA is the fallback.
const APP_HEADERS = {
  'User-Agent': 'DigitProperties/1.0 (+https://www.digitproperties.com)',
  Referer: 'https://www.digitproperties.com/',
};

const GOOGLE_MAPS_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';

const TILE_PROVIDERS: { url: (z: number, x: number, y: number) => string; headers?: Record<string, string>; credit: string }[] = [
  // NOTE: CARTO basemaps now return a 200 "API KEY REQUIRED" watermark image for
  // keyless tile requests, which can't be detected via onError — so it is not a
  // usable provider anymore.
  {
    url: (z, x, y) => `https://maps.wikimedia.org/osm-intl/${z}/${x}/${y}.png`,
    headers: APP_HEADERS,
    credit: '© OpenStreetMap',
  },
  {
    url: (z, x, y) => `https://a.tile.openstreetmap.fr/osmfr/${z}/${x}/${y}.png`,
    headers: APP_HEADERS,
    credit: '© OpenStreetMap',
  },
  {
    url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
    headers: APP_HEADERS,
    credit: '© OpenStreetMap',
  },
];

function lonLatToTileFraction(lon: number, lat: number, z: number) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

type Props = {
  coordinates?: { lat?: number; lng?: number } | null;
  addressLabel: string;
  /** Cleaner query used for geocoding (suburb/city/state), falls back to addressLabel. */
  geocodeQuery?: string;
};

type Coords = { lat: number; lng: number };

export function LocationMap({ coordinates, addressLabel, geocodeQuery }: Props) {
  const propCoords =
    typeof coordinates?.lat === 'number' && typeof coordinates?.lng === 'number' && !!(coordinates.lat || coordinates.lng)
      ? ({ lat: coordinates.lat, lng: coordinates.lng } as Coords)
      : null;
  const [geoCoords, setGeoCoords] = useState<Coords | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geoFailed, setGeoFailed] = useState(false);
  const [mapWidth, setMapWidth] = useState(0);
  const [providerIdx, setProviderIdx] = useState(0);
  const [tileFailed, setTileFailed] = useState(false);

  const coords = propCoords ?? geoCoords;
  const query = geocodeQuery || addressLabel;

  // Mirror the web: the map must display even when the listing has no stored
  // coordinates, so resolve the address through the app's geocode endpoint.
  useEffect(() => {
    if (propCoords || !query) return;
    let cancelled = false;
    setGeocoding(true);
    fetch(getApiUrl('geocode', { q: query }))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        const first = Array.isArray(d?.results) ? d.results[0] : null;
        if (first && typeof first.lat === 'number' && typeof first.lng === 'number') {
          setGeoCoords({ lat: first.lat, lng: first.lng });
        } else {
          setGeoFailed(true);
        }
      })
      .catch(() => !cancelled && setGeoFailed(true))
      .finally(() => !cancelled && setGeocoding(false));
    return () => {
      cancelled = true;
    };
  }, [propCoords, query]);

  if (!addressLabel && !coords) return null;

  const destination = coords ? `${coords.lat},${coords.lng}` : addressLabel;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
  const viewUrl = coords
    ? `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=${ZOOM}/${coords.lat}/${coords.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressLabel)}`;
  const openDirections = () => Linking.openURL(directionsUrl).catch(() => {});

  // Provider 0: Google Static Maps (preferred — the key is bundled publicly and
  // gives a proper Google road map). Providers 1..N: open tile servers.
  type Provider = { url: string; headers?: Record<string, string>; credit: string; fullImage?: boolean };
  const providers: Provider[] = [];
  let tileTop = 0;
  let markerLeft = '50%' as `${number}%`;
  let markerTop = '50%' as `${number}%`;
  if (coords) {
    if (GOOGLE_MAPS_KEY) {
      providers.push({
        url:
          `https://maps.googleapis.com/maps/api/staticmap?center=${coords.lat},${coords.lng}` +
          `&zoom=15&size=640x360&scale=2&maptype=roadmap` +
          `&markers=color:0x0d9488%7C${coords.lat},${coords.lng}&key=${GOOGLE_MAPS_KEY}`,
        // The key is HTTP-referrer restricted — send the allowed referer.
        headers: { Referer: 'https://www.digitproperties.com/' },
        credit: '© Google Maps',
        fullImage: true,
      });
    }
    const { x, y } = lonLatToTileFraction(coords.lng, coords.lat, ZOOM);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const fx = x - tx;
    const fy = y - ty;
    for (const p of TILE_PROVIDERS) {
      providers.push({ url: p.url(ZOOM, tx, ty), headers: p.headers, credit: p.credit });
    }
    // Stretch the 256px tile to the card width, then vertically center the
    // marker within the MAP_HEIGHT window (clamped so the map stays covered).
    const w = mapWidth || 256;
    tileTop = Math.min(0, Math.max(MAP_HEIGHT - w, MAP_HEIGHT / 2 - fy * w));
    markerLeft = `${fx * 100}%`;
    markerTop = `${fy * 100}%`;
  }
  const active = providers[providerIdx] ?? null;
  const advanceProvider = () => {
    if (providerIdx + 1 < providers.length) setProviderIdx(providerIdx + 1);
    else setTileFailed(true);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Location</Text>
      {addressLabel ? (
        <View style={styles.addrRow}>
          <Ionicons name="location-outline" size={16} color={colors.primary} />
          <Text style={styles.addr} numberOfLines={2}>{addressLabel}</Text>
        </View>
      ) : null}

      {active && !tileFailed ? (
        <Pressable onPress={() => Linking.openURL(viewUrl).catch(() => {})} accessibilityLabel="View location on map">
          <View style={styles.mapClip} onLayout={(e) => setMapWidth(e.nativeEvent.layout.width)}>
            {active.fullImage ? (
              <Image
                key={active.url}
                source={{ uri: active.url, headers: active.headers }}
                style={styles.tileFull}
                resizeMode="cover"
                onError={advanceProvider}
              />
            ) : (
              <View style={[styles.mapInner, { top: tileTop, width: mapWidth || '100%', height: mapWidth || '100%' }]}>
                <Image
                  key={active.url}
                  source={{ uri: active.url, headers: active.headers }}
                  style={styles.tile}
                  resizeMode="cover"
                  onError={advanceProvider}
                />
                <View style={[styles.markerWrap, { left: markerLeft, top: markerTop }]}>
                  <Ionicons name="location" size={30} color="#dc2626" />
                </View>
              </View>
            )}
            <Text style={styles.attribution}>{active.credit}</Text>
          </View>
        </Pressable>
      ) : geocoding ? (
        <View style={[styles.mapClip, styles.mapLoading]}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !geoFailed ? (
        <Pressable style={styles.mapClip} onPress={openDirections}>
          <TextPicture label="Map" style={StyleSheet.absoluteFill} />
        </Pressable>
      ) : null}

      <Pressable style={styles.dirBtn} onPress={openDirections} accessibilityRole="button">
        <Ionicons name="navigate-outline" size={17} color="#fff" />
        <Text style={styles.dirBtnText}>Get directions</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
  },
  section: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 10 },
  addrRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 12 },
  addr: { flex: 1, fontSize: 14, color: colors.body, lineHeight: 20 },
  mapClip: {
    width: '100%',
    height: MAP_HEIGHT,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.line,
  },
  mapInner: { position: 'absolute', left: 0 },
  tile: { width: '100%', height: '100%' },
  tileFull: { width: '100%', height: '100%' },
  markerWrap: { position: 'absolute', transform: [{ translateX: -15 }, { translateY: -30 }] },
  attribution: {
    position: 'absolute',
    right: 4,
    bottom: 2,
    fontSize: 9,
    color: '#475569',
    backgroundColor: 'rgba(255,255,255,0.75)',
    paddingHorizontal: 3,
    borderRadius: 2,
  },
  mapLoading: { alignItems: 'center', justifyContent: 'center' },
  dirBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  dirBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
