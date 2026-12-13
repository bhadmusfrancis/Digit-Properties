import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getApiUrl } from '../../lib/api';
import { colors, radius } from '../../lib/theme';
import { ScreenHeader } from '../../components/ScreenHeader';

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { token, signOut } = useAuth();
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const onDelete = () => {
    if (confirm.trim() !== 'DELETE') {
      Alert.alert('Confirmation required', 'Type DELETE in all caps to continue.');
      return;
    }
    Alert.alert(
      'Delete your account?',
      'This removes your profile, saved homes, and closes your listings. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!token) return;
            setLoading(true);
            try {
              const res = await fetch(getApiUrl('me/delete'), {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ confirm: 'DELETE' }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                Alert.alert('Could not delete', (data as { error?: string }).error || 'Try again later.');
                return;
              }
              await signOut();
              router.replace('/');
            } catch {
              Alert.alert('Network error', 'Check your connection and try again.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.flex} edges={['bottom']}>
      <ScreenHeader title="Account" />
      <View style={styles.body}>
        <Text style={styles.title}>Delete account</Text>
        <Text style={styles.bodyText}>
          This permanently deletes your Digit Properties account. Your listings are closed so they no longer
          appear in search. Saved homes and likes are removed.
        </Text>
        <Text style={styles.label}>Type DELETE to confirm</Text>
        <TextInput
          style={styles.input}
          value={confirm}
          onChangeText={setConfirm}
          autoCapitalize="characters"
          placeholder="DELETE"
          placeholderTextColor={colors.faint}
          editable={!loading}
        />
        <Pressable
          style={[styles.btn, (loading || confirm.trim() !== 'DELETE') && { opacity: 0.5 }]}
          onPress={onDelete}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Delete my account</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  back: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 4 },
  backText: { fontSize: 16, fontWeight: '600', color: colors.ink },
  body: { padding: 24 },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  bodyText: { fontSize: 15, color: colors.body, lineHeight: 22, marginTop: 12, marginBottom: 24 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 8 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.ink,
  },
  btn: {
    marginTop: 20,
    backgroundColor: colors.danger,
    paddingVertical: 16,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
