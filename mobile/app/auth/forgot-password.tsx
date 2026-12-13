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
import { getApiUrl } from '../../lib/api';
import { colors, radius } from '../../lib/theme';
import { useAppSafeArea } from '../../lib/safe-area';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { top: insetTop, bottom: insetBottom } = useAppSafeArea();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleSubmit = async () => {
    const e = email.trim();
    if (!e) {
      setMessage('Enter your email address');
      setStatus('error');
      return;
    }
    setMessage('');
    setStatus('sending');
    try {
      const res = await fetch(getApiUrl('auth/forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: e, client: 'app' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus('sent');
        setMessage(
          (data as { message?: string }).message ||
            'If an account exists with this email, you will receive a password reset link.'
        );
      } else {
        setStatus('error');
        setMessage((data as { error?: string }).error || 'Something went wrong');
      }
    } catch {
      setStatus('error');
      setMessage('Network error');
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
            <Ionicons name="key" size={24} color="#fff" />
          </View>
          <Text style={styles.title}>Forgot password</Text>
          <Text style={styles.sub}>
            Enter your email and we will send you a link to reset your password.
          </Text>

          {status === 'sent' ? (
            <>
              <View style={styles.sentBox}>
                <Ionicons name="mail-open-outline" size={22} color={colors.primaryDark} />
                <Text style={styles.sentText}>{message}</Text>
              </View>
              <Text style={styles.hint}>
                Open the email on this phone and tap the reset link — it will bring you back here. You can also
                paste the link on the next screen.
              </Text>
              <Pressable style={styles.button} onPress={() => router.push('/auth/reset-password')}>
                <Text style={styles.buttonText}>I have a reset link</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.faint}
                autoCapitalize="none"
                keyboardType="email-address"
                editable={status !== 'sending'}
              />
              {message ? <Text style={styles.error}>{message}</Text> : null}
              <Pressable
                style={[styles.button, status === 'sending' && { opacity: 0.7 }]}
                onPress={handleSubmit}
                disabled={status === 'sending'}
              >
                {status === 'sending' ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.buttonText}>Send reset link</Text>
                )}
              </Pressable>
            </>
          )}

          <Pressable style={styles.link} onPress={() => router.replace('/auth/signin')}>
            <Text style={styles.linkText}>Back to sign in</Text>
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
  sentBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 14,
  },
  sentText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.primaryDark },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 19, marginBottom: 16 },
});
