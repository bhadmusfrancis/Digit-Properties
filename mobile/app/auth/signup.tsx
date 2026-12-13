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

const PASSWORD_HINT = 'At least 8 characters, with uppercase, lowercase, and a number';

export default function SignUpScreen() {
  const router = useRouter();
  const { setAuth } = useAuth();
  const { top: insetTop, bottom: insetBottom } = useAppSafeArea();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError('');
    const n = name.trim();
    const e = email.trim();
    const p = password;
    if (!n || !e || !p) {
      setError('Fill in name, email, and password');
      return;
    }
    if (p.length < 8) {
      setError(PASSWORD_HINT);
      return;
    }
    if (!accepted) {
      setError('Please accept the Terms of Service and Privacy Policy');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('auth/mobile-signup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: n, email: e, password: p }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = typeof data.error === 'object' ? Object.values(data.error).flat().join(' ') : data.error;
        setError(msg || 'Sign up failed');
        return;
      }
      if (data.needVerification) {
        router.replace({ pathname: '/auth/verify-required', params: { email: data.email || email } });
        return;
      }
      if (data.token && data.user) {
        await setAuth(data.token, data.user);
        router.replace('/');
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
          <Pressable onPress={() => router.back()} style={styles.back} hitSlop={12}>
            <Ionicons name="close" size={26} color={colors.ink} />
          </Pressable>
          <View style={styles.logo}>
            <Ionicons name="home" size={26} color="#fff" />
          </View>
          <Text style={styles.title}>Create your account</Text>
          <Text style={styles.sub}>Save homes and list properties across Nigeria.</Text>

          <Text style={styles.label}>Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor={colors.faint}
            autoCapitalize="words"
            editable={!loading}
          />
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
          <Text style={styles.label}>Password</Text>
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
          <Pressable style={styles.checkRow} onPress={() => setAccepted((v) => !v)}>
            <Ionicons
              name={accepted ? 'checkbox' : 'square-outline'}
              size={22}
              color={accepted ? colors.primary : colors.faint}
            />
            <Text style={styles.checkText}>
              I agree to the{' '}
              <Text style={styles.legalLink} onPress={() => router.push('/legal/terms')}>
                Terms of Service
              </Text>{' '}
              and{' '}
              <Text style={styles.legalLink} onPress={() => router.push('/legal/privacy')}>
                Privacy Policy
              </Text>
            </Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable style={[styles.button, loading && { opacity: 0.7 }]} onPress={handleSubmit} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create account</Text>}
          </Pressable>
          <SocialAuthButtons onError={setError} disabled={loading} />
          <Pressable style={styles.link} onPress={() => router.push('/auth/signin')}>
            <Text style={styles.linkText}>Already have an account? Sign in</Text>
          </Pressable>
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
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  checkText: { flex: 1, fontSize: 13, color: colors.body, lineHeight: 20 },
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
  legalLink: { color: colors.primary, fontWeight: '600' },
});
