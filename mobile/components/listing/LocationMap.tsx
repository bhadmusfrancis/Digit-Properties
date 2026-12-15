import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../../lib/theme';
import { TextPicture } from '../TextPicture';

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

export function LocationMap({ coordinates, addressLabel }: Props) {
  const lat = coordinates?.lat;
  const lng = coordinates?.lng;
  const hasCoords = typeof lat === 'number' && typeof lng === 'number' && !!(lat || lng);
  if (!hasCoords && !addressLabel) return null;

  const directionsUrl = hasCoords
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressLabel)}`;
  const openDirections = () => Linking.openURL(directionsUrl).catch(() => {});

  const MapView = Maps?.default;
  const Marker = Maps?.Marker;

  return (
    <View style={styles.card}>
      <Text style={styles.section}>Location</Text>
      {addressLabel ? (
        <View style={styles.addrRow}>
          <Ionicons name="location-outline" size={16} color={colors.primary} />
          <Text style={styles.addr} numberOfLines={2}>{addressLabel}</Text>
        </View>
      ) : null}

      {hasCoords && MapView && Marker ? (
        <Pressable onPress={openDirections} accessibilityLabel="Open directions in Maps">
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: lat!,
              longitude: lng!,
              latitudeDelta: 0.008,
              longitudeDelta: 0.008,
            }}
            scrollEnabled={false}
            zoomEnabled={false}
            pitchEnabled={false}
            rotateEnabled={false}
            liteMode
          >
            <Marker coordinate={{ latitude: lat!, longitude: lng! }} />
          </MapView>
        </Pressable>
      ) : hasCoords ? (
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
