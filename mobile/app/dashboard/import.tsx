import { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, Switch, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { formatListingTypeLabel, formatPropertyTypeLabel } from '../../lib/constants';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

type ParsedListing = {
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: number;
  location: { address: string; city: string; state: string; suburb?: string };
  bedrooms: number;
  bathrooms: number;
  toilets?: number;
  area?: number;
  agentName?: string;
  agentPhone?: string;
  agentEmail?: string;
  rentPeriod?: string;
  amenities: string[];
  tags: string[];
};

type ParsedItem = { parsed: ParsedListing; confidence?: string; missing?: string[] };

type DupResult = { index: number; duplicates?: { _id: string; title?: string; price?: number }[] };

export default function ImportScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [text, setText] = useState('');
  const [multiple, setMultiple] = useState(false);
  const [items, setItems] = useState<ParsedItem[]>([]);
  const [dups, setDups] = useState<Record<number, NonNullable<DupResult['duplicates']>>>({});
  const [parsing, setParsing] = useState(false);
  const [creating, setCreating] = useState<number | null>(null);
  const [created, setCreated] = useState<Record<number, string>>({});

  const parse = async () => {
    if (!token) return;
    const trimmed = text.trim();
    if (trimmed.length < 10) return Alert.alert('Paste at least 10 characters from the message.');
    setParsing(true);
    setItems([]);
    setDups({});
    setCreated({});
    try {
      const res = await apiFetch('listings/parse-from-text', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed, multiple }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Parse failed', d?.error || 'Try again.');
      const list: ParsedItem[] = Array.isArray(d.listings)
        ? d.listings
        : d.parsed
          ? [{ parsed: d.parsed, confidence: d.confidence, missing: d.missing }]
          : [];
      if (!list.length) return Alert.alert('Nothing found', 'Could not extract a listing from the text.');
      setItems(list);

      const checkRes = await apiFetch('listings/check-duplicates', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listings: list.map(({ parsed: p }) => ({
            title: p.title,
            price: p.price,
            city: p.location?.city,
            state: p.location?.state,
            agentPhone: p.agentPhone || undefined,
          })),
        }),
      });
      if (checkRes.ok) {
        const dd = await checkRes.json();
        const map: Record<number, NonNullable<DupResult['duplicates']>> = {};
        for (const r of (dd.results || []) as DupResult[]) {
          if (r.duplicates?.length) map[r.index] = r.duplicates;
        }
        setDups(map);
      }
    } finally {
      setParsing(false);
    }
  };

  const createListing = async (item: ParsedItem, index: number) => {
    if (!token) return;
    const p = item.parsed;
    setCreating(index);
    try {
      const payload = {
        title: p.title,
        description: p.description,
        listingType: p.listingType,
        propertyType: p.propertyType,
        price: p.price,
        location: p.location,
        bedrooms: p.bedrooms,
        bathrooms: p.bathrooms,
        ...(p.toilets != null && { toilets: p.toilets }),
        ...(p.area != null && p.area > 0 && { area: p.area }),
        amenities: p.amenities || [],
        tags: [...(p.tags || []), 'wa-rewritten'],
        contactSource: 'author',
        ...(p.agentName && { agentName: p.agentName }),
        ...(p.agentPhone && { agentPhone: p.agentPhone }),
        ...(p.agentEmail && { agentEmail: p.agentEmail }),
        ...(p.listingType === 'rent' && p.rentPeriod && { rentPeriod: p.rentPeriod }),
        status: 'draft',
        images: [],
      };
      const res = await apiFetch('listings', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Create failed', d?.error || 'Try again.');
      setCreated((prev) => ({ ...prev, [index]: d._id }));
    } finally {
      setCreating(null);
    }
  };

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: (insets.top || 0) + 20 }]}>
        <Text style={styles.muted}>Sign in to import listings.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Import listings" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Import from WhatsApp</Text>
        <Text style={styles.sub}>Paste a WhatsApp message to auto-fill a listing.</Text>

        <TextInput
          style={[styles.input, styles.textarea]}
          multiline
          numberOfLines={8}
          placeholder="Paste the WhatsApp message here…"
          placeholderTextColor="#94a3b8"
          value={text}
          onChangeText={setText}
        />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Message contains multiple listings</Text>
          <Switch value={multiple} onValueChange={setMultiple} trackColor={{ true: TEAL }} />
        </View>
        <Pressable style={[styles.btn, parsing && styles.disabled]} disabled={parsing} onPress={parse}>
          {parsing ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Parse</Text>}
        </Pressable>

        {items.map((item, i) => {
          const p = item.parsed;
          const dupList = dups[i] || [];
          const createdId = created[i];
          return (
            <View key={i} style={styles.card}>
              <Text style={styles.cardTitle} numberOfLines={2}>{p.title}</Text>
              <Text style={styles.meta}>
                {formatListingTypeLabel(p.listingType)} · {formatPropertyTypeLabel(p.propertyType)} · {formatPrice(p.price, p.rentPeriod)}
              </Text>
              <Text style={styles.meta}>
                {[p.location?.suburb, p.location?.city, p.location?.state].filter(Boolean).join(', ')}
                {p.bedrooms ? ` · ${p.bedrooms} bd` : ''}{p.bathrooms ? ` · ${p.bathrooms} ba` : ''}
              </Text>
              {!!item.missing?.length && (
                <Text style={styles.warn}>Missing: {item.missing.join(', ')}</Text>
              )}
              {dupList.length > 0 && (
                <View style={styles.dupBox}>
                  <Text style={styles.dupTitle}>Possible duplicates</Text>
                  {dupList.slice(0, 3).map((d) => (
                    <Pressable key={d._id} onPress={() => router.push(`/listings/${d._id}`)}>
                      <Text style={styles.dupLink} numberOfLines={1}>• {d.title || d._id}{d.price ? ` — ${formatPrice(d.price)}` : ''}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {createdId ? (
                <Pressable onPress={() => router.push(`/listings/${createdId}`)}>
                  <Text style={styles.createdLink}>Created — view listing →</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={[styles.btn, styles.btnSmall, creating === i && styles.disabled]}
                  disabled={creating !== null}
                  onPress={() => createListing(item, i)}
                >
                  {creating === i ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create as draft</Text>}
                </Pressable>
              )}
            </View>
          );
        })}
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
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a' },
  textarea: { minHeight: 160, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  switchLabel: { fontSize: 14, color: '#0f172a', flex: 1 },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  btnSmall: { paddingVertical: 10, marginTop: 14 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  disabled: { opacity: 0.6 },
  muted: { fontSize: 14, color: '#64748b' },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginTop: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  meta: { fontSize: 13, color: '#475569', marginTop: 5 },
  warn: { fontSize: 13, color: '#b45309', marginTop: 8 },
  dupBox: { backgroundColor: '#fffbeb', borderRadius: 8, padding: 10, marginTop: 10 },
  dupTitle: { fontSize: 12, fontWeight: '700', color: '#b45309', textTransform: 'uppercase' },
  dupLink: { fontSize: 13, color: '#0c4a6e', marginTop: 6 },
  createdLink: { fontSize: 14, fontWeight: '600', color: TEAL, marginTop: 14 },
});
