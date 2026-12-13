import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, Switch,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { AD_PLACEMENT_LABELS } from '../dashboard/ads/index';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';
const PLACEMENTS = ['home_featured', 'search', 'listing_detail', 'trends'] as const;
const TIERS = ['starter', 'pro', 'premium'] as const;

type TierConfig = {
  tier: string;
  maxListings?: number;
  maxImages?: number;
  maxVideos?: number;
  maxCategories?: number;
  priceMonthly?: number;
  canFeatured?: boolean;
  canHighlighted?: boolean;
};

export default function AdminConfigScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [newReq, setNewReq] = useState(false);
  const [editReq, setEditReq] = useState(false);
  const [autoPublish, setAutoPublish] = useState(false);
  const [adsenseEnabled, setAdsenseEnabled] = useState(false);
  const [tiers, setTiers] = useState<TierConfig[]>([]);
  const [editTier, setEditTier] = useState<string | null>(null);
  const [tf, setTf] = useState<Record<string, string>>({});
  const [pricing, setPricing] = useState<Record<string, { pricePerDay?: number; pricePerHour?: number; pricePerWeek?: number; pricePerMonth?: number }>>({});
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const [modRes, trRes, subRes, adRes] = await Promise.all([
        apiFetch('admin/config/listing-moderation', { token }),
        apiFetch('admin/config/trends', { token }),
        apiFetch('admin/config/subscription', { token }),
        apiFetch('admin/config/ads', { token }),
      ]);
      const mod = await modRes.json().catch(() => ({}));
      const tr = await trRes.json().catch(() => ({}));
      const sub = await subRes.json().catch(() => ({}));
      const ad = await adRes.json().catch(() => ({}));
      setNewReq(!!mod?.newListingsRequireApproval);
      setEditReq(!!mod?.editedListingsRequireApproval);
      setAutoPublish(!!tr?.autoPublish);
      const tierList = Array.isArray(sub) ? sub : Array.isArray(sub?.tiers) ? sub.tiers : Array.isArray(sub?.configs) ? sub.configs : [];
      setTiers(tierList);
      if (ad?.placementPricing) {
        setPricing(ad.placementPricing);
        const inputs: Record<string, string> = {};
        for (const p of PLACEMENTS) {
          const v = ad.placementPricing[p]?.pricePerDay ?? ad.placementPricing['listings']?.pricePerDay;
          if (v != null) inputs[p] = String(v);
        }
        setPriceInputs(inputs);
      }
      setAdsenseEnabled(!!ad?.adsenseEnabled);
    } finally {
      setLoading(false);
    }
  }, [token, user?.role]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const saveModeration = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('admin/config/listing-moderation', {
        method: 'PUT', token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newListingsRequireApproval: newReq, editedListingsRequireApproval: editReq }),
      });
      if (!res.ok) Alert.alert('Failed', 'Could not save moderation settings.');
      else Alert.alert('Saved', 'Listing moderation updated.');
    } finally { setBusy(false); }
  };

  const saveTrends = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('admin/config/trends', {
        method: 'PUT', token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoPublish }),
      });
      if (!res.ok) Alert.alert('Failed', 'Could not save trends config.');
      else Alert.alert('Saved', 'Trends config updated.');
    } finally { setBusy(false); }
  };

  const saveTier = async () => {
    if (!editTier) return;
    setBusy(true);
    try {
      const res = await apiFetch('admin/config/subscription', {
        method: 'PUT', token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: editTier,
          maxListings: Number(tf.maxListings),
          maxImages: Number(tf.maxImages),
          maxVideos: Number(tf.maxVideos),
          maxCategories: Number(tf.maxCategories),
          priceMonthly: Number(tf.priceMonthly),
          canFeatured: tf.canFeatured === 'yes',
          canHighlighted: tf.canHighlighted === 'yes',
        }),
      });
      if (!res.ok) Alert.alert('Failed', 'Could not save tier.');
      else { Alert.alert('Saved', `${editTier} tier updated.`); setEditTier(null); load(); }
    } finally { setBusy(false); }
  };

  const saveAdsPricing = async () => {
    setBusy(true);
    try {
      const next = { ...pricing };
      for (const p of PLACEMENTS) {
        const v = Number(priceInputs[p]);
        if (v > 0) next[p] = { ...(next[p] || {}), pricePerDay: v };
      }
      const res = await apiFetch('admin/config/ads', {
        method: 'PUT', token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placementPricing: next, adsenseEnabled }),
      });
      if (!res.ok) Alert.alert('Failed', 'Could not save ad config.');
      else Alert.alert('Saved', 'Ad config updated.');
    } finally { setBusy(false); }
  };

  const openTierEditor = (t: TierConfig) => {
    setEditTier(t.tier);
    setTf({
      maxListings: String(t.maxListings ?? ''),
      maxImages: String(t.maxImages ?? ''),
      maxVideos: String(t.maxVideos ?? ''),
      maxCategories: String(t.maxCategories ?? ''),
      priceMonthly: String(t.priceMonthly ?? ''),
      canFeatured: t.canFeatured ? 'yes' : 'no',
      canHighlighted: t.canHighlighted ? 'yes' : 'no',
    });
  };

  if (user?.role !== 'admin') {
    return (
      <View style={[styles.center, { paddingTop: topPad }]}>
        <Text style={styles.msg}>Admin only.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Site config" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Listing moderation</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>New listings require approval</Text>
                <Switch value={newReq} onValueChange={setNewReq} trackColor={{ true: TEAL }} />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Edited listings require approval</Text>
                <Switch value={editReq} onValueChange={setEditReq} trackColor={{ true: TEAL }} />
              </View>
              <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={saveModeration}>
                <Text style={styles.btnText}>Save</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Trends</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Auto-publish generated trends</Text>
                <Switch value={autoPublish} onValueChange={setAutoPublish} trackColor={{ true: TEAL }} />
              </View>
              <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={saveTrends}>
                <Text style={styles.btnText}>Save</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Subscription tiers</Text>
              {tiers.length === 0 && <Text style={styles.muted}>No tier config returned.</Text>}
              {tiers.map((t) => (
                <Pressable key={t.tier} style={styles.tierRow} onPress={() => openTierEditor(t)}>
                  <Text style={styles.tierName}>{t.tier}</Text>
                  <Text style={styles.meta}>₦{Number(t.priceMonthly ?? 0).toLocaleString()}/mo · {t.maxListings ?? '—'} listings · edit →</Text>
                </Pressable>
              ))}
              {editTier && (
                <View style={styles.tierForm}>
                  <Text style={styles.tierName}>{editTier}</Text>
                  {(['maxListings', 'maxImages', 'maxVideos', 'maxCategories', 'priceMonthly'] as const).map((f) => (
                    <TextInput
                      key={f}
                      style={styles.input}
                      placeholder={f}
                      placeholderTextColor="#94a3b8"
                      keyboardType="numeric"
                      value={tf[f] || ''}
                      onChangeText={(v) => setTf((p) => ({ ...p, [f]: v }))}
                    />
                  ))}
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>Featured</Text>
                    <Switch value={tf.canFeatured === 'yes'} onValueChange={(v) => setTf((p) => ({ ...p, canFeatured: v ? 'yes' : 'no' }))} trackColor={{ true: TEAL }} />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>Highlighted</Text>
                    <Switch value={tf.canHighlighted === 'yes'} onValueChange={(v) => setTf((p) => ({ ...p, canHighlighted: v ? 'yes' : 'no' }))} trackColor={{ true: TEAL }} />
                  </View>
                  <View style={styles.formRow}>
                    <Pressable style={styles.cancelBtn} onPress={() => setEditTier(null)}><Text style={styles.cancelText}>Cancel</Text></Pressable>
                    <Pressable style={[styles.btn, { flex: 1 }, busy && styles.disabled]} disabled={busy} onPress={saveTier}>
                      <Text style={styles.btnText}>Save tier</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ad pricing (₦/day per placement)</Text>
              {PLACEMENTS.map((p) => (
                <View key={p} style={styles.priceRow}>
                  <Text style={styles.priceLabel}>{AD_PLACEMENT_LABELS[p]}</Text>
                  <TextInput
                    style={[styles.input, styles.priceInput]}
                    keyboardType="numeric"
                    value={priceInputs[p] || ''}
                    onChangeText={(v) => setPriceInputs((prev) => ({ ...prev, [p]: v }))}
                  />
                </View>
              ))}
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>AdSense fallback enabled</Text>
                <Switch value={adsenseEnabled} onValueChange={setAdsenseEnabled} trackColor={{ true: TEAL }} />
              </View>
              <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={saveAdsPricing}>
                <Text style={styles.btnText}>Save</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  msg: { fontSize: 16, color: '#64748b' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a', marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  switchLabel: { fontSize: 14, color: '#0f172a', flex: 1, marginRight: 10 },
  btn: { backgroundColor: TEAL, borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginTop: 14 },
  btnText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.6 },
  muted: { fontSize: 13, color: '#64748b' },
  tierRow: { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e2e8f0' },
  tierName: { fontSize: 15, fontWeight: '600', color: '#0f172a', textTransform: 'capitalize' },
  meta: { fontSize: 13, color: '#64748b', marginTop: 3 },
  tierForm: { marginTop: 10, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e2e8f0', paddingTop: 12 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#0f172a' },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 11 },
  cancelText: { color: '#64748b', fontWeight: '600' },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 },
  priceLabel: { fontSize: 13, color: '#0f172a', flex: 1 },
  priceInput: { width: 110 },
});
