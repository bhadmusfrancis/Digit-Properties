import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Linking, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../../lib/theme';
import { TextPicture } from '../TextPicture';
import { getApiUrl } from '../../lib/api';

// react-native-maps is a native module — present in current builds; guard
// anyway so older installs just see the address + directions link.
let Maps: typeof import('react-native-maps') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Maps = require('react-native-maps');
} catch {
  Maps = null;
}

type Props = {
  coordinates?: { lat?: number; lng?: number } | null;
  addressLabel: string;
};

type Coords = { lat: number; lng: number };

export function LocationMap({ coordinates, addressLabel }: Props) {
  const propCoords =
    typeof coordinates?.lat === 'number' && typeof coordinates?.lng === 'number' && !!(coordinates.lat || coordinates.lng)
      ? ({ lat: coordinates.lat, lng: coordinates.lng } as Coords)
      : null;
  const [geoCoords, setGeoCoords] = useState<Coords | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geoFailed, setGeoFailed] = useState(false);

  const coords = propCoords ?? geoCoords;

  // Mirror the web: the map must display even when the listing has no stored
  // coordinates, so resolve the address through the app's geocode endpoint.
  useEffect(() => {
    if (propCoords || !addressLabel) return;
    let cancelled = false;
    setGeocoding(true);
    fetch(getApiUrl('geocode', { q: addressLabel }))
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
  }, [propCoords, addressLabel]);

  if (!addressLabel && !coords) return null;

  const destination = coords ? `${coords.lat},${coords.lng}` : addressLabel;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
  const openDirections = () => Linking.openURL(directionsUrl).catch(() => {});

  const MapView = Maps?.default;
  const Marker = Maps?.Marker;
  const showMap = !!coords && !!MapView && !!Marker;

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Location</Text>
      {addressLabel ? (
        <View style={styles.addrRow}>
          <Ionicons name="location-outline" size={16} color={colors.primary} />
          <Text style={styles.addr} numberOfLines={2}>{addressLabel}</Text>
        </View>
      ) : null}

      {showMap ? (
        <Pressable onPress={openDirections} accessibilityLabel="Open directions in Maps">
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: coords!.lat,
              longitude: coords!.lng,
              latitudeDelta: 0.01,
              longitudeDelta: 0.01,
            }}
            scrollEnabled={false}
            zoomEnabled={false}
            pitchEnabled={false}
            rotateEnabled={false}
            pointerEvents="none"
          >
            <Marker coordinate={{ latitude: coords!.lat, longitude: coords!.lng }} />
          </MapView>
        </Pressable>
      ) : geocoding ? (
        <View style={[styles.map, styles.mapLoading]}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !geoFailed && addressLabel ? (
        <Pressable style={styles.map} onPress={openDirections}>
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
  map: { width: '100%', height: 180, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.line },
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
