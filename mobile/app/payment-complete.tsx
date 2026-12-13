import { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../lib/theme';

/** Deep-link target after Paystack/Flutterwave redirects (digitproperties://payment-complete). */
export default function PaymentCompleteScreen() {
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => {
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/home');
    }, 1200);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.text}>Finishing up…</Text>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/home'))}>
        <Text style={styles.link}>Continue</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24 },
  text: { marginTop: 16, fontSize: 16, color: colors.body },
  link: { marginTop: 20, fontSize: 15, fontWeight: '600', color: colors.primary },
});
