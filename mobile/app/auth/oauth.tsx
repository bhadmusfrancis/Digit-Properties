import { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { decodeBase64Url } from '../../lib/social-auth';
import { colors } from '../../lib/theme';

/**
 * Target of the `digitproperties://auth/oauth` deep link emitted by the
 * website's mobile OAuth bridge. Without this route expo-router bounces the
 * link to +not-found and the app appears to flicker to an error screen after
 * sign-in. It also completes sign-in itself as a fallback when
 * openAuthSessionAsync already resolved with the same URL.
 */
export default function OAuthScreen() {
  const router = useRouter();
  const { setAuth } = useAuth();
  const params = useLocalSearchParams<{ token?: string; user?: string; error?: string }>();

  useEffect(() => {
    const token = typeof params.token === 'string' ? params.token : '';
    const userB64 = typeof params.user === 'string' ? params.user : '';
    const error = typeof params.error === 'string' ? params.error : '';

    if (token && userB64) {
      try {
        const user = JSON.parse(decodeBase64Url(userB64)) as { id?: string; email?: string };
        if (user?.id && user?.email) {
          void setAuth(token, user as Parameters<typeof setAuth>[1]).then(() => router.replace('/'));
          return;
        }
      } catch {
        /* fall through */
      }
    }
    router.replace(error ? '/auth/signin' : '/');
  }, [params, setAuth, router]);

  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.text}>Completing sign-in…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  text: { marginTop: 12, fontSize: 15, fontWeight: '600', color: colors.muted },
});
