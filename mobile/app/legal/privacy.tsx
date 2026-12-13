import { StyleSheet, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LegalDocument } from '../../components/LegalDocument';
import { PRIVACY_DOC } from '../../lib/legal-content';
import { colors } from '../../lib/theme';
import { useAppSafeArea } from '../../lib/safe-area';

export default function PrivacyScreen() {
  const router = useRouter();
  const { top: insetTop } = useAppSafeArea();
  return (
    <SafeAreaView style={styles.flex} edges={['left', 'right']}>
      <View style={[styles.bar, { paddingTop: insetTop + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
      </View>
      <LegalDocument doc={PRIVACY_DOC} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  bar: { paddingHorizontal: 16, paddingBottom: 8 },
  back: { alignSelf: 'flex-start', padding: 4 },
});
