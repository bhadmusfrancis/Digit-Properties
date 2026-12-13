import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getApiUrl } from '../../lib/api';
import { colors, radius } from '../../lib/theme';
import { useAppSafeArea } from '../../lib/safe-area';

const PASSWORD_HINT = 'At least 8 characters, with uppercase, lowercase, and a number';
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/;

/** Accepts a raw token or a pasted reset link like .../auth/reset-password?token=abc */
function extractToken(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    return url.searchParams.get('token')?.trim() || '';
  } catch {
    return trimmed;
  }
}

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { top: insetTop, bottom: insetBottom } = useAppSafeArea();
  const params = useLocalSearchParams<{ token?: string }>();
  const deepLinkToken = typeof params.token === 'string' ? params.token : '';
  const [tokenInput, setTokenInput] = useState(deepLinkToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async () => {
    setError('');
    const token = extractToken(tokenInput);
    if (!token) {
      setError('Paste the reset link from your email, or tap the link to open it here.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 8 || !PASSWORD_RE.test(password)) {
      setError(PASSWORD_HINT);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('auth/reset-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDone(true);
      } else {
        setError((data as { error?: string }).error || 'Failed to reset password');
      }
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insetTop + 8, paddingBottom: Math.max(insetBottom, 24) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable onPress={() => router.back()} style={styles.back} hitSlop={12}>
            <Ionicons name="close" size={26} color={colors.ink} />
          </Pressable>
          <View style={styles.logo}>
            <Ionicons name="lock-closed" size={24} color="#fff" />
          </View>

          {done ? (
            <>
              <Text style={styles.title}>Password updated</Text>
              <Text style={styles.sub}>Your password has been reset. You can sign in now.</Text>
              <Pressable style={styles.button} onPress={() => router.replace('/auth/signin')}>
                <Text style={styles.buttonText}>Go to sign in</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.title}>Set new password</Text>
              <Text style={styles.sub}>Enter your new password below.</Text>

              {!deepLinkToken ? (
                <>
                  <Text style={styles.label}>Reset link</Text>
                  <TextInput
                    style={styles.input}
                    value={tokenInput}
                    onChangeText={setTokenInput}
                    placeholder="Paste the reset link from your email"
                    placeholderTextColor={colors.faint}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!loading}
                  />
                </>
              ) : null}

              <Text style={styles.label}>New password</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.faint}
                secureTextEntry
                editable={!loading}
              />
              <Text style={styles.hint}>{PASSWORD_HINT}</Text>
              <Text style={styles.label}>Confirm password</Text>
              <TextInput
                style={styles.input}
                value={confirm}
                onChangeText={setConfirm}
                placeholder="••••••••"
                placeholderTextColor={colors.faint}
                secureTextEntry
                editable={!loading}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                style={[styles.button, loading && { opacity: 0.7 }]}
                onPress={handleSubmit}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Update password</Text>}
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 24 },
  back: { alignSelf: 'flex-start', marginBottom: 12 },
  logo: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  sub: { fontSize: 15, color: colors.muted, marginTop: 6, marginBottom: 24, lineHeight: 22 },
  label: { fontSize: 14, fontWeight: '600', color: colors.body, marginBottom: 6 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    marginBottom: 16,
    color: colors.ink,
  },
  hint: { fontSize: 12, color: colors.muted, marginTop: -8, marginBottom: 12 },
  error: { color: colors.danger, fontSize: 14, marginBottom: 12 },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
