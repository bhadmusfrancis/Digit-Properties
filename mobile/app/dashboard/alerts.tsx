import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, Switch, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  LISTING_TYPE, PROPERTY_TYPES, NIGERIAN_STATES, RENT_PERIODS,
  formatListingTypeLabel, formatPropertyTypeLabel,
} from '../../lib/constants';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type SavedAlert = {
  _id: string;
  name: string;
  filters?: {
    listingType?: string; propertyType?: string; minPrice?: number; maxPrice?: number;
    state?: string; city?: string; suburb?: string; bedrooms?: number; bathrooms?: number;
    rentPeriod?: string; tags?: string[];
  };
  notifyPush?: boolean;
  notifyEmail?: boolean;
};

function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.pill, active && styles.pillActive]} onPress={onPress}>
      <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
    </Pressable>
  );
}

export default function AlertsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // `state` is a reserved param in React Navigation — routes pass it as `st`.
  const params = useLocalSearchParams<{ q?: string; st?: string; state?: string; listingType?: string }>();
  const { token } = useAuth();
  const [alerts, setAlerts] = useState<SavedAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [listingType, setListingType] = useState<string | undefined>(
    typeof params.listingType === 'string' ? params.listingType : undefined
  );
  const [propertyType, setPropertyType] = useState<string | undefined>();
  const [state, setState] = useState<string | undefined>(
    typeof params.st === 'string' ? params.st : typeof params.state === 'string' ? params.state : undefined
  );
  const [city, setCity] = useState(typeof params.q === 'string' ? params.q : '');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [rentPeriod, setRentPeriod] = useState<string | undefined>();
  const [notifyPush, setNotifyPush] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(true);

  const load = useCallback(async () => {
    if (!token) return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('alerts', { token });
      const d = await res.json();
      setAlerts(Array.isArray(d) ? d : []);
    } catch {
      setAlerts([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async () => {
    if (!token) return;
    const n = name.trim();
    if (!n) return Alert.alert('Name required', 'Give this alert a name.');
    const filters: SavedAlert['filters'] = {};
    if (listingType) filters.listingType = listingType;
    if (propertyType) filters.propertyType = propertyType;
    if (state) filters.state = state;
    if (city.trim()) filters.city = city.trim();
    const min = Number(minPrice.replace(/[^\d.]/g, ''));
    const max = Number(maxPrice.replace(/[^\d.]/g, ''));
    if (min > 0) filters.minPrice = min;
    if (max > 0) filters.maxPrice = max;
    const beds = Number(bedrooms);
    const baths = Number(bathrooms);
    if (beds > 0) filters.bedrooms = beds;
    if (baths > 0) filters.bathrooms = baths;
    if (rentPeriod) filters.rentPeriod = rentPeriod;

    setSaving(true);
    try {
      const res = await apiFetch('alerts', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: n, filters, notifyPush, notifyEmail }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Could not save alert', d?.error || 'Please try again.');
      setShowForm(false);
      setName('');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = (id: string) => {
    Alert.alert('Delete alert', 'Stop receiving notifications for this search?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await apiFetch(`alerts/${id}`, { method: 'DELETE', token });
          load();
        },
      },
    ]);
  };

  const filterSummary = (a: SavedAlert) => {
    const f = a.filters || {};
    return [
      f.listingType && formatListingTypeLabel(f.listingType),
      f.propertyType && formatPropertyTypeLabel(f.propertyType),
      [f.suburb, f.city, f.state].filter(Boolean).join(', ') || undefined,
      f.minPrice || f.maxPrice
        ? `₦${(f.minPrice || 0).toLocaleString()} – ${f.maxPrice ? `₦${f.maxPrice.toLocaleString()}` : 'any'}`
        : undefined,
      f.bedrooms ? `${f.bedrooms}+ bed` : undefined,
      f.rentPeriod ? `per ${f.rentPeriod}` : undefined,
    ].filter(Boolean).join(' · ');
  };

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: (insets.top || 0) + 20 }]}>
        <Text style={styles.emptySub}>Sign in to manage alerts.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Saved alerts" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.sub}>Get notified when new listings match your search.</Text>

        {!showForm && (
          <Pressable style={styles.newBtn} onPress={() => setShowForm(true)}>
            <Text style={styles.newBtnText}>+ New alert</Text>
          </Pressable>
        )}

        {showForm && (
          <View style={styles.form}>
            <TextInput style={styles.input} placeholder="Alert name" placeholderTextColor="#94a3b8" value={name} onChangeText={setName} />
            <Text style={styles.label}>Listing type</Text>
            <View style={styles.pillRow}>
              {Object.values(LISTING_TYPE).map((t) => (
                <Pill key={t} label={formatListingTypeLabel(t)} active={listingType === t}
                  onPress={() => setListingType(listingType === t ? undefined : t)} />
              ))}
            </View>
            <Text style={styles.label}>Property type</Text>
            <View style={styles.pillRow}>
              {PROPERTY_TYPES.map((t) => (
                <Pill key={t} label={formatPropertyTypeLabel(t)} active={propertyType === t}
                  onPress={() => setPropertyType(propertyType === t ? undefined : t)} />
              ))}
            </View>
            <Text style={styles.label}>State</Text>
            <View style={styles.pillRow}>
              {NIGERIAN_STATES.map((s) => (
                <Pill key={s} label={s} active={state === s} onPress={() => setState(state === s ? undefined : s)} />
              ))}
            </View>
            <TextInput style={styles.input} placeholder="City / area" placeholderTextColor="#94a3b8" value={city} onChangeText={setCity} />
            <View style={styles.twoCol}>
              <TextInput style={[styles.input, styles.half]} placeholder="Min ₦" placeholderTextColor="#94a3b8" keyboardType="numeric" value={minPrice} onChangeText={setMinPrice} />
              <TextInput style={[styles.input, styles.half]} placeholder="Max ₦" placeholderTextColor="#94a3b8" keyboardType="numeric" value={maxPrice} onChangeText={setMaxPrice} />
            </View>
            <View style={styles.twoCol}>
              <TextInput style={[styles.input, styles.half]} placeholder="Min bedrooms" placeholderTextColor="#94a3b8" keyboardType="numeric" value={bedrooms} onChangeText={setBedrooms} />
              <TextInput style={[styles.input, styles.half]} placeholder="Min bathrooms" placeholderTextColor="#94a3b8" keyboardType="numeric" value={bathrooms} onChangeText={setBathrooms} />
            </View>
            {listingType === 'rent' && (
              <>
                <Text style={styles.label}>Rent period</Text>
                <View style={styles.pillRow}>
                  {RENT_PERIODS.map((p) => (
                    <Pill key={p} label={`per ${p}`} active={rentPeriod === p}
                      onPress={() => setRentPeriod(rentPeriod === p ? undefined : p)} />
                  ))}
                </View>
              </>
            )}
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Push notifications</Text>
              <Switch value={notifyPush} onValueChange={setNotifyPush} trackColor={{ true: TEAL }} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Email notifications</Text>
              <Switch value={notifyEmail} onValueChange={setNotifyEmail} trackColor={{ true: TEAL }} />
            </View>
            <View style={styles.formActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowForm(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.saveBtn, saving && styles.disabled]} disabled={saving} onPress={save}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Save alert</Text>}
              </Pressable>
            </View>
          </View>
        )}

        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : alerts.length === 0 && !showForm ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No alerts yet</Text>
            <Text style={styles.emptySub}>Save a search and we'll notify you about matching listings.</Text>
          </View>
        ) : (
          alerts.map((a) => (
            <View key={a._id} style={styles.card}>
              <View style={styles.cardRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{a.name}</Text>
                  {!!filterSummary(a) && <Text style={styles.cardSub}>{filterSummary(a)}</Text>}
                  <Text style={styles.cardMeta}>
                    {[a.notifyPush && 'Push', a.notifyEmail && 'Email'].filter(Boolean).join(' + ') || 'Notifications off'}
                  </Text>
                </View>
                <Pressable onPress={() => remove(a._id)} hitSlop={8}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 14, color: '#64748b', marginTop: 4, marginBottom: 16 },
  newBtn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginBottom: 16 },
  newBtnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  form: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#e2e8f0' },
  label: { fontSize: 13, fontWeight: '600', color: '#475569', marginTop: 14, marginBottom: 8 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a', marginTop: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, color: '#334155', fontWeight: '500' },
  pillTextActive: { color: '#fff' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  switchLabel: { fontSize: 15, color: '#0f172a' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  cancelBtnText: { color: '#64748b', fontWeight: '600' },
  saveBtn: { backgroundColor: TEAL, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, minWidth: 110, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.6 },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a' },
  emptySub: { fontSize: 14, color: '#64748b', marginTop: 8, textAlign: 'center' },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a' },
  cardSub: { fontSize: 13, color: '#475569', marginTop: 4 },
  cardMeta: { fontSize: 12, color: '#94a3b8', marginTop: 6 },
  deleteText: { color: '#dc2626', fontWeight: '600', fontSize: 14 },
});
