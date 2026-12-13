import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, Image, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch, getApiUrl } from '../../lib/api';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';
const MAX_DOCS = 5;

const TYPES = [
  { value: 'verified_individual', label: 'Verified Individual', hint: 'For private landlords and sellers' },
  { value: 'registered_agent', label: 'Registered Agent', hint: 'For licensed agents — requires your position' },
  { value: 'registered_developer', label: 'Registered Developer', hint: 'For development companies — requires your position' },
] as const;

type VReq = {
  _id: string;
  type: string;
  status: string;
  createdAt?: string;
  reviewNote?: string;
};

export default function ApplyVerificationScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const [requests, setRequests] = useState<VReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<string>('verified_individual');
  const [companyPosition, setCompanyPosition] = useState('');
  const [message, setMessage] = useState('');
  const [docs, setDocs] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('verification/request', { token });
      const d = await res.json();
      setRequests(Array.isArray(d) ? d : []);
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const uploadDoc = async () => {
    if (!token || docs.length >= MAX_DOCS) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return Alert.alert('Permission needed', 'Allow photo access to upload documents.');
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
    if (result.canceled || !result.assets[0]) return;
    setUploading(true);
    try {
      const asset = result.assets[0];
      const formData = new FormData();
      (formData as any).append('file', {
        uri: asset.uri,
        type: asset.mimeType || 'image/jpeg',
        name: asset.uri.split('/').pop() || 'document.jpg',
      });
      formData.append('folder', 'verification');
      const res = await fetch(getApiUrl('upload'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const d = await res.json();
      if (!res.ok || !d?.url) return Alert.alert('Upload failed', d?.error || 'Try again.');
      setDocs((prev) => [...prev, d.url]);
    } finally {
      setUploading(false);
    }
  };

  const needsPosition = type !== 'verified_individual';
  const pending = requests.find((r) => r.status === 'pending');

  const submit = async () => {
    if (!token) return;
    if (docs.length === 0) return Alert.alert('Add at least one supporting document.');
    if (needsPosition && companyPosition.trim().length < 2) {
      return Alert.alert('Position required', 'Enter your role/position at the company.');
    }
    setBusy(true);
    try {
      const res = await apiFetch('verification/request', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          documentUrls: docs,
          companyPosition: needsPosition ? companyPosition.trim() : undefined,
          message: message.trim() || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Request failed', d?.error || 'Please try again.');
      Alert.alert('Request submitted', 'Our team will review your documents.');
      setDocs([]);
      setMessage('');
      setCompanyPosition('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: (insets.top || 0) + 20 }]}>
        <Text style={styles.muted}>Sign in to apply for verification.</Text>
      </View>
    );
  }

  const badge = (s: string) =>
    s === 'approved' ? styles.badgeGreen : s === 'rejected' ? styles.badgeRed : styles.badgeAmber;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Verification" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Text style={styles.sub}>Get a verified badge on your profile and listings.</Text>

        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 24 }} />
        ) : (
          <>
            {requests.map((r) => (
              <View key={r._id} style={styles.reqCard}>
                <View style={styles.reqRow}>
                  <Text style={styles.reqType}>{TYPES.find((t) => t.value === r.type)?.label || r.type}</Text>
                  <Text style={[styles.badgeStyle, badge(r.status)]}>{r.status}</Text>
                </View>
                <Text style={styles.reqDate}>{r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-NG') : ''}</Text>
                {!!r.reviewNote && <Text style={styles.muted}>{r.reviewNote}</Text>}
              </View>
            ))}

            {pending ? (
              <Text style={styles.muted}>You have a request under review — we'll notify you when it's processed.</Text>
            ) : (
              <View style={styles.form}>
                <Text style={styles.label}>Apply as</Text>
                {TYPES.map((t) => (
                  <Pressable key={t.value} style={[styles.typeCard, type === t.value && styles.typeCardActive]} onPress={() => setType(t.value)}>
                    <Text style={[styles.typeLabel, type === t.value && styles.typeLabelActive]}>{t.label}</Text>
                    <Text style={styles.muted}>{t.hint}</Text>
                  </Pressable>
                ))}

                {needsPosition && (
                  <>
                    <Text style={styles.label}>Your position at the company</Text>
                    <TextInput style={styles.input} placeholder="e.g. Sales Manager" placeholderTextColor="#94a3b8" value={companyPosition} onChangeText={setCompanyPosition} />
                  </>
                )}

                <Text style={styles.label}>Supporting documents ({docs.length}/{MAX_DOCS})</Text>
                <View style={styles.docRow}>
                  {docs.map((u) => (
                    <Pressable key={u} onLongPress={() => setDocs((p) => p.filter((x) => x !== u))}>
                      <Image source={{ uri: u }} style={styles.docThumb} />
                    </Pressable>
                  ))}
                  {docs.length < MAX_DOCS && (
                    <Pressable style={[styles.docThumb, styles.docAdd]} onPress={uploadDoc} disabled={uploading}>
                      {uploading ? <ActivityIndicator color={TEAL} /> : <Text style={styles.docAddText}>+</Text>}
                    </Pressable>
                  )}
                </View>
                <Text style={styles.muted}>ID, CAC documents, licence — up to {MAX_DOCS} files. Long-press to remove.</Text>

                <Text style={styles.label}>Message (optional)</Text>
                <TextInput style={[styles.input, styles.textarea]} multiline numberOfLines={3} placeholder="Anything we should know" placeholderTextColor="#94a3b8" value={message} onChangeText={setMessage} />

                <Pressable style={[styles.btn, (busy || uploading) && styles.disabled]} disabled={busy || uploading} onPress={submit}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Submit request</Text>}
                </Pressable>
              </View>
            )}
          </>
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
  reqCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  reqRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reqType: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  reqDate: { fontSize: 12, color: '#94a3b8', marginTop: 4 },
  badgeStyle: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', textTransform: 'capitalize' },
  badgeGreen: { backgroundColor: '#d1fae5', color: '#047857' },
  badgeAmber: { backgroundColor: '#fef3c7', color: '#b45309' },
  badgeRed: { backgroundColor: '#fee2e2', color: '#b91c1c' },
  form: { marginTop: 8 },
  label: { fontSize: 14, fontWeight: '600', color: '#475569', marginTop: 16, marginBottom: 8 },
  typeCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  typeCardActive: { borderColor: TEAL, borderWidth: 2 },
  typeLabel: { fontSize: 15, fontWeight: '600', color: '#0f172a', marginBottom: 2 },
  typeLabelActive: { color: TEAL },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a' },
  textarea: { minHeight: 80, textAlignVertical: 'top' },
  docRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  docThumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: '#e2e8f0' },
  docAdd: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#cbd5e1', borderStyle: 'dashed', backgroundColor: '#fff' },
  docAddText: { fontSize: 24, color: TEAL },
  muted: { fontSize: 13, color: '#64748b', marginTop: 8 },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  disabled: { opacity: 0.6 },
});
