import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../../lib/theme';

/**
 * Landing target for digitproperties://auth/verify-email?verified=1|error=...
 * The email is verified server-side before the redirect reaches here.
 */
export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ verified?: string; error?: string }>();
  const ok = params.verified === '1' && !params.error;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <View style={[styles.icon, !ok && styles.iconError]}>
          <Ionicons name={ok ? 'checkmark' : 'alert'} size={28} color="#fff" />
        </View>
        <Text style={styles.title}>{ok ? 'Email verified' : 'Verification failed'}</Text>
        <Text style={styles.body}>
          {ok
            ? 'Your email address is confirmed. You can sign in now.'
            : 'This verification link is invalid or has expired. Sign up again or request a new verification email.'}
        </Text>
        <Pressable style={styles.button} onPress={() => router.replace('/auth/signin')}>
          <Text style={styles.buttonText}>Go to sign in</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    alignItems: 'center',
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  iconError: { backgroundColor: colors.danger },
  title: { fontSize: 20, fontWeight: 'bold', color: colors.ink },
  body: { fontSize: 15, color: colors.body, marginTop: 10, lineHeight: 22, textAlign: 'center' },
  button: {
    marginTop: 20,
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
