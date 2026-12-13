import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radius } from '../lib/theme';

export default function NotFound() {
  const router = useRouter();
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Page not found</Text>
      <Text style={styles.body}>That screen does not exist in Digit Properties.</Text>
      <Pressable style={styles.btn} onPress={() => router.replace('/home')}>
        <Text style={styles.btnText}>Go home</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: colors.bg },
  title: { fontSize: 22, fontWeight: '800', color: colors.ink },
  body: { fontSize: 15, color: colors.muted, marginTop: 8, textAlign: 'center' },
  btn: { marginTop: 20, backgroundColor: colors.primary, paddingVertical: 14, paddingHorizontal: 24, borderRadius: radius.md },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
