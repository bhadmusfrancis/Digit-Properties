import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppSafeArea } from '../../../lib/safe-area';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import SignInScreen from '../../auth/signin';
import { colors, radius } from '../../../lib/theme';

function Row({
  icon,
  label,
  hint,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={[styles.icon, danger && { backgroundColor: '#fee2e2' }]}>
        <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

export default function AccountScreen() {
  const { top: insetTop } = useAppSafeArea();
  const router = useRouter();
  const { user, isLoaded, signOut } = useAuth();
  const isAdmin = user?.role === 'admin';

  if (!isLoaded) {
    return <View style={styles.flex} />;
  }

  if (!user) {
    return <SignInScreen embedded />;
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={{ paddingTop: insetTop + 12, paddingBottom: 48 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{user.name?.[0]?.toUpperCase() || 'U'}</Text>
        </View>
        <Text style={styles.name}>{user.name}</Text>
        <Text style={styles.email}>{user.email}</Text>
      </View>

      <Pressable style={styles.listCta} onPress={() => router.push('/listings/new')}>
        <Ionicons name="add-circle" size={22} color="#fff" />
        <Text style={styles.listCtaText}>List a property</Text>
      </Pressable>

      <Text style={styles.section}>Activity</Text>
      <View style={styles.group}>
        <Row
          icon="home-outline"
          label="My listings"
          hint="Edit, boost, mark sold or rented"
          onPress={() => router.push('/(tabs)/listings')}
        />
        <Row
          icon="heart-outline"
          label="Saved homes"
          onPress={() => router.push('/(tabs)/saved')}
        />
        <Row
          icon="chatbubble-ellipses-outline"
          label="Messages"
          hint="Chat about listings"
          onPress={() => router.push('/messages')}
        />
        <Row
          icon="flag-outline"
          label="Claims"
          hint="Properties you have claimed"
          onPress={() => router.push('/dashboard/claims')}
        />
        <Row
          icon="person-outline"
          label="Profile & verification"
          onPress={() => router.push('/(tabs)/dashboard/profile')}
        />
      </View>

      {isAdmin ? (
        <>
          <Text style={styles.section}>Admin</Text>
          <View style={styles.group}>
            <Row icon="settings-outline" label="Admin home" onPress={() => router.push('/(tabs)/admin')} />
            <Row icon="people-outline" label="Users" onPress={() => router.push('/admin/users')} />
            <Row icon="list-outline" label="All listings" onPress={() => router.push('/admin/listings')} />
            <Row icon="checkmark-done-outline" label="Claims review" onPress={() => router.push('/admin/claims')} />
          </View>
        </>
      ) : null}

      <Text style={styles.section}>Support</Text>
      <View style={styles.group}>
        <Row icon="information-circle-outline" label="About" onPress={() => router.push('/about')} />
        <Row icon="document-text-outline" label="Terms of Service" onPress={() => router.push('/legal/terms')} />
        <Row icon="shield-checkmark-outline" label="Privacy Policy" onPress={() => router.push('/legal/privacy')} />
        <Row icon="help-circle-outline" label="Help" onPress={() => router.push('/support')} />
      </View>

      <Text style={styles.section}>Account</Text>
      <View style={styles.group}>
        <Row icon="log-out-outline" label="Sign out" onPress={() => signOut()} />
        <Row
          icon="trash-outline"
          label="Delete account"
          hint="Required by App Store guidelines"
          danger
          onPress={() => router.push('/settings/delete-account')}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  head: { alignItems: 'center', paddingHorizontal: 20, marginBottom: 20 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: '800', color: colors.primaryDark },
  name: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 12 },
  email: { fontSize: 14, color: colors.muted, marginTop: 4 },
  listCta: {
    marginHorizontal: 20,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  listCtaText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  section: {
    marginTop: 24,
    marginBottom: 8,
    marginHorizontal: 24,
    fontSize: 12,
    fontWeight: '700',
    color: colors.faint,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  group: {
    marginHorizontal: 16,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { fontSize: 16, fontWeight: '600', color: colors.ink },
  rowHint: { fontSize: 12, color: colors.muted, marginTop: 2 },
});
