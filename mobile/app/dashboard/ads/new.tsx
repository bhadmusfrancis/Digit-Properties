import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, Image, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../../../contexts/AuthContext';
import { apiFetch, getApiUrl } from '../../../lib/api';
import { formatPrice } from '../../../lib/format';
import { AD_PLACEMENT_LABELS } from './index';
import { ScreenHeader } from '../../../components/ScreenHeader';

const TEAL = '#0d9488';
const PAYMENT_REDIRECT = 'digitproperties://payment-complete';
const PLACEMENTS = ['home_featured', 'search', 'listing_detail', 'trends'] as const;
const MODES = ['daily', 'weekly', 'monthly', 'hourly'] as const;

type Pricing = { pricePerDay?: number; pricePerHour?: number; pricePerWeek?: number; pricePerMonth?: number; currency?: string };

export default function NewAdScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [placement, setPlacement] = useState<string>('home_featured');
  const [pricing, setPricing] = useState<Record<string, Pricing>>({});
  const [media, setMedia] = useState<{ url: string; public_id: string; type: 'image' | 'video' } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [daysFromNow, setDaysFromNow] = useState('0');
  const [duration, setDuration] = useState('7');
  const [mode, setMode] = useState<(typeof MODES)[number]>('daily');
  const [targetUrl, setTargetUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [createdAd, setCreatedAd] = useState<{ id: string; amount: number } | null>(null);
  const [gateway, setGateway] = useState<'paystack' | 'flutterwave' | 'wallet'>('paystack');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch('ads', { token });
      const d = await res.json();
      if (d?.placementPricing) setPricing(d.placementPricing);
    } catch { /* pricing optional */ }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const priceFor = (p: string): Pricing | undefined => pricing[p] || (p === 'search' ? pricing['listings'] : undefined);

  const estimate = (): number | null => {
    const pr = priceFor(placement);
    if (!pr) return null;
    const n = Math.max(1, parseInt(duration, 10) || 1);
    if (mode === 'hourly') return n * (pr.pricePerHour || 0);
    if (mode === 'weekly') return n * (pr.pricePerWeek || (pr.pricePerDay || 0) * 7);
    if (mode === 'monthly') return n * (pr.pricePerMonth || (pr.pricePerDay || 0) * 30);
    return n * (pr.pricePerDay || 0);
  };

  const pickMedia = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return Alert.alert('Permission needed', 'Allow photo access to upload ad media.');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.85,
    });
    if (result.canceled || !token || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const isVideo = asset.type === 'video';
      const filename = asset.uri.split('/').pop() || (isVideo ? 'video.mp4' : 'image.jpg');
      const formData = new FormData();
      (formData as any).append('file', {
        uri: asset.uri,
        type: isVideo ? (asset.mimeType || 'video/mp4') : (asset.mimeType || 'image/jpeg'),
        name: filename,
      });
      formData.append('folder', 'ads');
      const res = await fetch(getApiUrl('upload'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const d = await res.json();
      if (!res.ok || !d?.url) return Alert.alert('Upload failed', d?.error || 'Try again.');
      setMedia({ url: d.url, public_id: d.public_id, type: isVideo ? 'video' : 'image' });
    } finally {
      setUploading(false);
    }
  };

  const create = async () => {
    if (!token) return;
    if (!media) return Alert.alert('Add an image or video for the ad.');
    if (!targetUrl.trim() || !/^https?:\/\//i.test(targetUrl.trim())) {
      return Alert.alert('Target URL', 'Enter the full https:// link the ad opens.');
    }
    const start = new Date();
    start.setDate(start.getDate() + Math.max(0, parseInt(daysFromNow, 10) || 0));
    const n = Math.max(1, parseInt(duration, 10) || 1);
    const ms =
      mode === 'hourly' ? n * 3600_000 :
      mode === 'weekly' ? n * 7 * 24 * 3600_000 :
      mode === 'monthly' ? n * 30 * 24 * 3600_000 :
      n * 24 * 3600_000;
    setBusy(true);
    try {
      const res = await apiFetch('ads', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          placement,
          media,
          startDate: start.toISOString(),
          endDate: new Date(start.getTime() + ms).toISOString(),
          targetUrl: targetUrl.trim(),
          pricingMode: mode,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Could not create ad', d?.error || 'Please try again.');
      setCreatedAd({ id: d.ad?._id || d._id, amount: Number(d.amount ?? 0) });
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    if (!token || !createdAd) return;
    setBusy(true);
    try {
      const res = await apiFetch('payments/ad', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adId: createdAd.id, gateway, client: 'app' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Payment failed', d?.error || 'Please try again.');
      if (d?.paidWithWallet) {
        Alert.alert('Paid', 'Ad paid from your wallet. It goes live once approved.');
        return router.back();
      }
      const url = d?.authorization_url || d?.link;
      if (url) {
        await WebBrowser.openAuthSessionAsync(url, PAYMENT_REDIRECT);
        Alert.alert('Payment', 'If your payment succeeded the ad goes live once approved.');
        router.back();
      }
    } finally {
      setBusy(false);
    }
  };

  const est = estimate();

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Create ad" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">

        {!createdAd ? (
          <>
            <Text style={styles.label}>Placement</Text>
            <View style={styles.pillRow}>
              {PLACEMENTS.map((p) => (
                <Pressable key={p} style={[styles.pill, placement === p && styles.pillActive]} onPress={() => setPlacement(p)}>
                  <Text style={[styles.pillText, placement === p && styles.pillTextActive]}>{AD_PLACEMENT_LABELS[p]}</Text>
                </Pressable>
              ))}
            </View>
            {!!priceFor(placement)?.pricePerDay && (
              <Text style={styles.muted}>
                {formatPrice(priceFor(placement)!.pricePerDay!)}/day
                {priceFor(placement)?.pricePerHour ? ` · ${formatPrice(priceFor(placement)!.pricePerHour!)}/hr` : ''}
              </Text>
            )}

            <Text style={styles.label}>Media</Text>
            {media?.type === 'image' ? (
              <Image source={{ uri: media.url }} style={styles.preview} />
            ) : media ? (
              <View style={[styles.preview, styles.previewVideo]}><Text style={styles.muted}>Video selected</Text></View>
            ) : null}
            <Pressable style={styles.uploadBtn} onPress={pickMedia} disabled={uploading}>
              <Text style={styles.uploadBtnText}>{uploading ? 'Uploading…' : media ? 'Replace media' : 'Choose image or video'}</Text>
            </Pressable>

            <Text style={styles.label}>Schedule</Text>
            <View style={styles.rowGap}>
              <TextInput style={[styles.input, styles.half]} placeholder="Start in days (0 = now)" placeholderTextColor="#94a3b8" keyboardType="numeric" value={daysFromNow} onChangeText={setDaysFromNow} />
              <TextInput style={[styles.input, styles.half]} placeholder="Duration" placeholderTextColor="#94a3b8" keyboardType="numeric" value={duration} onChangeText={setDuration} />
            </View>
            <View style={styles.pillRow}>
              {MODES.map((m) => (
                <Pressable key={m} style={[styles.pill, mode === m && styles.pillActive]} onPress={() => setMode(m)}>
                  <Text style={[styles.pillText, mode === m && styles.pillTextActive]}>
                    {m === 'hourly' ? 'Hours' : m === 'weekly' ? 'Weeks' : m === 'monthly' ? 'Months' : 'Days'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Target link</Text>
            <TextInput style={styles.input} placeholder="https://…" placeholderTextColor="#94a3b8" autoCapitalize="none" keyboardType="url" value={targetUrl} onChangeText={setTargetUrl} />

            {est != null && est > 0 && <Text style={styles.estimate}>Estimated: {formatPrice(est)}</Text>}

            <Pressable style={[styles.btn, (busy || uploading) && styles.disabled]} disabled={busy || uploading} onPress={create}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create ad</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ad created — complete payment</Text>
              <Text style={styles.amount}>{formatPrice(createdAd.amount)}</Text>
              <Text style={styles.muted}>Your ad goes live after payment and admin approval.</Text>
            </View>
            <Text style={styles.label}>Pay with</Text>
            <View style={styles.pillRow}>
              {(['paystack', 'flutterwave', 'wallet'] as const).map((g) => (
                <Pressable key={g} style={[styles.pill, gateway === g && styles.pillActive]} onPress={() => setGateway(g)}>
                  <Text style={[styles.pillText, gateway === g && styles.pillTextActive]}>
                    {g === 'wallet' ? 'Ad credit' : g === 'paystack' ? 'Paystack' : 'Flutterwave'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={pay}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Pay {formatPrice(createdAd.amount)}</Text>}
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a', marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '600', color: '#475569', marginTop: 18, marginBottom: 8 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  pillTextActive: { color: '#fff' },
  muted: { fontSize: 13, color: '#64748b', marginTop: 8 },
  preview: { width: '100%', height: 160, borderRadius: 12, backgroundColor: '#e2e8f0' },
  previewVideo: { alignItems: 'center', justifyContent: 'center' },
  uploadBtn: { marginTop: 10, borderWidth: 1, borderColor: TEAL, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  uploadBtnText: { color: TEAL, fontWeight: '600' },
  rowGap: { flexDirection: 'row', gap: 10 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a' },
  half: { flex: 1 },
  estimate: { fontSize: 15, fontWeight: '700', color: TEAL, marginTop: 16 },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  disabled: { opacity: 0.6 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 20, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#0f172a' },
  amount: { fontSize: 26, fontWeight: '700', color: TEAL, marginVertical: 8 },
});
