import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { ScreenHeader } from '../../components/ScreenHeader';

const TEAL = '#0d9488';

export default function AdminEmailsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const [templates, setTemplates] = useState<Record<string, { subject: string; body: string }>>({});
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || user?.role !== 'admin') return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch('admin/emails', { token });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setTemplates(d?.templates || {});
        setEmailConfigured(!!d?.emailConfigured);
      }
    } finally {
      setLoading(false);
    }
  }, [token, user?.role]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openEditor = (key: string) => {
    setEditKey(key);
    setSubject(templates[key]?.subject || '');
    setBody(templates[key]?.body || '');
  };

  const save = async () => {
    if (!editKey) return;
    setBusy(true);
    try {
      const res = await apiFetch('admin/emails', {
        method: 'PUT',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: editKey, subject, body }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Failed', d?.error || 'Try again.');
      setEditKey(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('admin/emails/test', { method: 'POST', token });
      const d = await res.json().catch(() => ({}));
      Alert.alert(res.ok ? 'Test sent' : 'Test failed', d?.message || d?.error || (res.ok ? 'Check the admin inbox.' : 'Email is not configured.'));
    } finally {
      setBusy(false);
    }
  };

  if (user?.role !== 'admin') {
    return (
      <View style={[styles.center, { paddingTop: topPad }]}>
        <Text style={styles.msg}>Admin only.</Text>
      </View>
    );
  }

  const keys = Object.keys(templates);

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Email templates" />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <View style={styles.statusRow}>
          <Text style={emailConfigured ? styles.ok : styles.warn}>
            {emailConfigured ? 'Email sending configured' : 'Email not configured'}
          </Text>
          <Pressable style={[styles.btn, busy && styles.disabled]} disabled={busy} onPress={sendTest}>
            <Text style={styles.btnText}>Send test</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 32 }} />
        ) : (
          keys.map((k) => (
            <View key={k} style={styles.card}>
              {editKey === k ? (
                <>
                  <Text style={styles.key}>{k}</Text>
                  <TextInput style={styles.input} placeholder="Subject" placeholderTextColor="#94a3b8" value={subject} onChangeText={setSubject} />
                  <TextInput
                    style={[styles.input, styles.textarea]}
                    placeholder="Body (HTML allowed)"
                    placeholderTextColor="#94a3b8"
                    multiline
                    numberOfLines={8}
                    value={body}
                    onChangeText={setBody}
                  />
                  <View style={styles.formRow}>
                    <Pressable style={styles.cancelBtn} onPress={() => setEditKey(null)}>
                      <Text style={styles.cancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable style={[styles.btn, { flex: 1 }, busy && styles.disabled]} disabled={busy} onPress={save}>
                      <Text style={styles.btnText}>Save template</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.cardRow}>
                    <Text style={styles.key}>{k}</Text>
                    <Pressable onPress={() => openEditor(k)}>
                      <Text style={styles.editLink}>Edit</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>{templates[k]?.subject || '(no subject)'}</Text>
                </>
              )}
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  msg: { fontSize: 16, color: '#64748b' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a', marginBottom: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 10 },
  ok: { fontSize: 13, color: '#047857', fontWeight: '600', flex: 1 },
  warn: { fontSize: 13, color: '#b45309', fontWeight: '600', flex: 1 },
  btn: { backgroundColor: TEAL, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  disabled: { opacity: 0.6 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  key: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 8 },
  meta: { fontSize: 13, color: '#64748b' },
  editLink: { fontSize: 14, fontWeight: '600', color: TEAL },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#0f172a', marginTop: 8 },
  textarea: { minHeight: 140, textAlignVertical: 'top' },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  cancelText: { color: '#64748b', fontWeight: '600' },
});
