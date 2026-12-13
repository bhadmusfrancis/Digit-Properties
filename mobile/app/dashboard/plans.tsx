import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';
const PAYMENT_REDIRECT = 'digitproperties://payment-complete';

type Pkg = {
  tier: string;
  label: string;
  priceMonthly: number;
  boostDays: number;
  maxListings: number;
  maxImages: number;
  maxVideos: number;
  maxCategories: number;
  canFeatured: boolean;
  canHighlighted: boolean;
  socialFacebook: boolean;
  socialTwitter: boolean;
  socialPosting: string;
  isStarter: boolean;
};

export default function PlansScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [loading, setLoading] = useState(true);
  const [gateway, setGateway] = useState<'paystack' | 'flutterwave'>('paystack');
  const [busyTier, setBusyTier] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('packages');
      const d = await res.json();
      setPackages(Array.isArray(d) ? d : []);
    } catch {
      setPackages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const upgrade = async (tier: string) => {
    if (!token) {
      router.push('/auth/signin');
      return;
    }
    setBusyTier(tier);
    try {
      const res = await apiFetch('payments/subscription', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, gateway, client: 'app' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Upgrade failed', d?.error || 'Please try again.');
      const url = d?.authorization_url || d?.link;
      if (url) {
        await WebBrowser.openAuthSessionAsync(url, PAYMENT_REDIRECT);
        Alert.alert('Payment', 'If your payment succeeded your plan will update shortly.');
      } else if (d?.subscriptionTier) {
        Alert.alert('Done', d?.message || `Plan set to ${tier}.`);
      }
    } finally {
      setBusyTier(null);
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Plans" />
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.sub}>Choose a monthly plan for your listings.</Text>

        <View style={styles.gatewayRow}>
          <Text style={styles.label}>Pay with</Text>
          {(['paystack', 'flutterwave'] as const).map((g) => (
            <Pressable key={g} style={[styles.pill, gateway === g && styles.pillActive]} onPress={() => setGateway(g)}>
              <Text style={[styles.pillText, gateway === g && styles.pillTextActive]}>{g === 'paystack' ? 'Paystack' : 'Flutterwave'}</Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : (
          packages.map((p) => (
            <View key={p.tier} style={[styles.card, p.tier === 'premium' && styles.cardPremium]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>{p.label}</Text>
                <Text style={styles.price}>
                  {p.priceMonthly > 0 ? `${formatPrice(p.priceMonthly)}/mo` : 'Free'}
                </Text>
              </View>
              <View style={styles.featList}>
                <Text style={styles.feat}>Up to {p.maxListings} active listings</Text>
                <Text style={styles.feat}>{p.maxImages} images · {p.maxVideos} videos per listing</Text>
                <Text style={styles.feat}>{p.maxCategories} categories · {p.boostDays} boost days</Text>
                {p.canHighlighted && <Text style={styles.feat}>Highlighted placement</Text>}
                {p.canFeatured && <Text style={styles.feat}>Featured placement</Text>}
                {p.socialPosting !== 'none' && <Text style={styles.feat}>Social: {p.socialPosting.replace(/_/g, ' ')}</Text>}
              </View>
              {!p.isStarter && (
                <Pressable
                  style={[styles.btn, busyTier === p.tier && styles.disabled]}
                  disabled={busyTier !== null}
                  onPress={() => upgrade(p.tier)}
                >
                  {busyTier === p.tier ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.btnText}>Upgrade to {p.label}</Text>
                  )}
                </Pressable>
              )}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 14, color: '#64748b', marginTop: 4, marginBottom: 16 },
  gatewayRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  label: { fontSize: 14, color: '#475569', fontWeight: '600' },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  pillTextActive: { color: '#fff' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 20, marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardPremium: { borderColor: TEAL, borderWidth: 2 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  price: { fontSize: 16, fontWeight: '700', color: TEAL },
  featList: { marginTop: 12, gap: 6 },
  feat: { fontSize: 14, color: '#475569' },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  disabled: { opacity: 0.6 },
});
