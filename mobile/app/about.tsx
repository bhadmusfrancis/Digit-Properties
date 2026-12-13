import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../lib/theme';
import { ScreenHeader } from '../components/ScreenHeader';

const CONTACT_EMAIL = 'contact@digitproperties.com';

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const topPad = (insets.top || 0) + 20;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="About" />
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>About Digit Properties</Text>
          <Text style={styles.heroSub}>
            Your trusted partner for real estate advertisement, property development, land titling, development
            documentation, property valuation, and document verification across Nigeria.
          </Text>
        </View>

        <Text style={styles.p}>
          Digit Properties is a Nigerian real estate platform that connects buyers, sellers, renters, and developers
          with the right properties and the right paperwork. We develop property ourselves and support others with
          land titling, development documentation, property valuation for different purposes, and verification of key
          documents such as Survey plans and Certificates of Occupancy (C of O).
        </Text>
        <Text style={styles.p}>
          Digit Properties is a brand of FABHA International, with offices in Lagos, Ibadan, and Warri. Reach us at{' '}
          <Text style={styles.link} onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}>
            {CONTACT_EMAIL}
          </Text>
          .
        </Text>

        <Text style={styles.sectionTitle}>Who we are</Text>
        <Text style={styles.p}>
          FABHA International built Digit Properties to make Nigerian real estate more transparent — from finding a
          home or plot of land to verifying Survey plans and C of O documents before you pay. Our team combines
          marketplace technology with on-the-ground experience in Lagos, Ibadan, and the Niger Delta markets.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>FABHA International</Text>
          <Text style={styles.cardText}>Parent company operating Digit Properties across Nigeria.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Digit Properties Team</Text>
          <Text style={styles.cardText}>Marketplace, listings, and customer support based in Lagos, Ibadan, and Warri.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Contact</Text>
          <Pressable onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}>
            <Text style={styles.link}>{CONTACT_EMAIL}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { padding: 16, paddingBottom: 12, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line },
  backText: { fontSize: 16, color: '#0c4a6e', fontWeight: '500' },
  list: { paddingBottom: 40 },
  hero: { backgroundColor: colors.primary, padding: 24, marginBottom: 20 },
  heroTitle: { fontSize: 26, fontWeight: '800', color: '#fff' },
  heroSub: { fontSize: 15, color: 'rgba(255,255,255,0.9)', marginTop: 10, lineHeight: 22 },
  p: { fontSize: 15, color: colors.body, lineHeight: 23, paddingHorizontal: 20, marginBottom: 14 },
  link: { color: colors.primary, fontWeight: '600' },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: colors.ink, paddingHorizontal: 20, marginTop: 10, marginBottom: 10 },
  card: { marginHorizontal: 20, marginBottom: 10, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: colors.line },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardText: { fontSize: 14, color: colors.body, marginTop: 4 },
});
