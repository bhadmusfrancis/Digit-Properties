import { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  TextInput, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../contexts/AuthContext';
import { apiFetch } from '../../../lib/api';
import { ScreenHeader } from '../../../components/ScreenHeader';

const TEAL = '#0d9488';
const CATEGORIES = ['news', 'insight', 'journal'] as const;
const STATUSES = ['draft', 'published'] as const;

export default function AdminTrendEditScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<string>('news');
  const [author, setAuthor] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<string>('draft');
  const topPad = (insets.top || 0) + 20;

  const load = useCallback(async () => {
    if (!token || !id) return setLoading(false);
    setLoading(true);
    try {
      const res = await apiFetch(`admin/trends/${id}`, { token });
      const d = await res.json().catch(() => ({}));
      const p = d?.post || d;
      if (res.ok && p) {
        setTitle(p.title || '');
        setSlug(p.slug || '');
        setExcerpt(p.excerpt || '');
        setContent(p.content || '');
        setCategory(p.category || 'news');
        setAuthor(p.author || '');
        setImageUrl(p.imageUrl || '');
        setStatus(p.status || 'draft');
      }
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async () => {
    if (title.trim().length < 3) return Alert.alert('Title is required (min 3 chars).');
    setSaving(true);
    try {
      const res = await apiFetch(`admin/trends/${id}`, {
        method: 'PUT',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          slug: slug.trim() || undefined,
          excerpt: excerpt.trim(),
          content,
          category,
          author: author.trim() || undefined,
          imageUrl: imageUrl.trim() || undefined,
          imageRightsConfirmed: Boolean(imageUrl.trim()),
          status,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Failed to save', d?.error || 'Try again.');
      Alert.alert('Saved', 'Post updated.', [{ text: 'OK', onPress: () => router.back() }]);
    } finally {
      setSaving(false);
    }
  };

  if (user?.role !== 'admin') {
    return (
      <View style={[styles.center, { paddingTop: topPad }]}>
        <Text style={styles.msg}>Admin only.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Edit trend" />
      {loading ? (
        <ActivityIndicator size="large" color={TEAL} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text style={styles.pageTitle}>Edit post</Text>
          <Text style={styles.label}>Title</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} />
          <Text style={styles.label}>Slug</Text>
          <TextInput style={styles.input} value={slug} onChangeText={setSlug} autoCapitalize="none" />
          <Text style={styles.label}>Excerpt</Text>
          <TextInput style={[styles.input, styles.smallArea]} value={excerpt} onChangeText={setExcerpt} multiline />
          <Text style={styles.label}>Content (HTML)</Text>
          <TextInput style={[styles.input, styles.textarea]} value={content} onChangeText={setContent} multiline />
          <Text style={styles.label}>Category</Text>
          <View style={styles.pillRow}>
            {CATEGORIES.map((c) => (
              <Pressable key={c} style={[styles.pill, category === c && styles.pillActive]} onPress={() => setCategory(c)}>
                <Text style={[styles.pillText, category === c && styles.pillTextActive]}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Status</Text>
          <View style={styles.pillRow}>
            {STATUSES.map((s) => (
              <Pressable key={s} style={[styles.pill, status === s && styles.pillActive]} onPress={() => setStatus(s)}>
                <Text style={[styles.pillText, status === s && styles.pillTextActive]}>{s}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Author</Text>
          <TextInput style={styles.input} value={author} onChangeText={setAuthor} />
          <Text style={styles.label}>Image URL</Text>
          <TextInput style={styles.input} value={imageUrl} onChangeText={setImageUrl} autoCapitalize="none" />
          <Pressable style={[styles.btn, saving && styles.disabled]} disabled={saving} onPress={save}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Save changes</Text>}
          </Pressable>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  msg: { fontSize: 16, color: '#64748b' },
  header: { padding: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  form: { padding: 16, paddingBottom: 40 },
  pageTitle: { fontSize: 22, fontWeight: '700', color: '#0f172a', marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '600', color: '#475569', marginTop: 14, marginBottom: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: '#0f172a' },
  smallArea: { minHeight: 60, textAlignVertical: 'top' },
  textarea: { minHeight: 200, textAlignVertical: 'top' },
  pillRow: { flexDirection: 'row', gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '600', color: '#334155', textTransform: 'capitalize' },
  pillTextActive: { color: '#fff' },
  btn: { backgroundColor: TEAL, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  disabled: { opacity: 0.6 },
});
