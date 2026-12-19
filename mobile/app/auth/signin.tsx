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
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getApiUrl } from '../../lib/api';
import { SocialAuthButtons } from '../../components/SocialAuthButtons';
import { colors, radius } from '../../lib/theme';
import { useAppSafeArea } from '../../lib/safe-area';

export default function SignInScreen({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const { setAuth } = useAuth();
  const { top: insetTop, bottom: insetBottom } = useAppSafeArea();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError('');
    const e = email.trim();
    const p = password;
    if (!e || !p) {
      setError('Enter email and password');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('auth/mobile-signin'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: e, password: p }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = data as { error?: string; code?: string };
        if (res.status === 403 && err.code === 'NEED_VERIFICATION') {
          setError(err.error || 'Please verify your email before signing in.');
        } else {
          setError(err.error || 'Sign in failed');
        }
        return;
      }
      if (data.token && data.user) {
        await setAuth(data.token, data.user);
        if (!embedded) router.replace('/');
      } else {
        setError('Invalid response');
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
          {!embedded ? (
            <Pressable onPress={() => router.back()} style={styles.back} hitSlop={12}>
              <Ionicons name="close" size={26} color={colors.ink} />
            </Pressable>
          ) : null}
          <View style={styles.logo}>
            <Ionicons name="home" size={26} color="#fff" />
          </View>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.sub}>Sign in to save homes and contact listers.</Text>

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!loading}
          />
          <View style={styles.passwordRow}>
            <Text style={styles.label}>Password</Text>
            <Pressable onPress={() => router.push('/auth/forgot-password')}>
              <Text style={styles.forgot}>Forgot password?</Text>
            </Pressable>
          </View>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={colors.faint}
            secureTextEntry
            editable={!loading}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable style={[styles.button, loading && { opacity: 0.7 }]} onPress={handleSubmit} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign in</Text>}
          </Pressable>
          <SocialAuthButtons onError={setError} disabled={loading} />
          <Pressable style={styles.link} onPress={() => router.push('/auth/signup')}>
            <Text style={styles.linkText}>Don&apos;t have an account? Sign up</Text>
          </Pressable>
          <Text style={styles.legal}>
            By continuing you agree to our{' '}
            <Text style={styles.legalLink} onPress={() => router.push('/legal/terms')}>
              Terms
            </Text>{' '}
            and{' '}
            <Text style={styles.legalLink} onPress={() => router.push('/legal/privacy')}>
              Privacy Policy
            </Text>
            .
          </Text>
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
  sub: { fontSize: 15, color: colors.muted, marginTop: 6, marginBottom: 24 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontSize: 14, fontWeight: '600', color: colors.body, marginBottom: 6 },
  forgot: { fontSize: 14, color: colors.primary, fontWeight: '600' },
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
  error: { color: colors.danger, fontSize: 14, marginBottom: 12 },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: { alignItems: 'center', marginTop: 20 },
  linkText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  legal: { marginTop: 28, fontSize: 12, color: colors.muted, textAlign: 'center', lineHeight: 18 },
  legalLink: { color: colors.primary, fontWeight: '600' },
});
