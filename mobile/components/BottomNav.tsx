import { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Keyboard, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useAppSafeArea } from '../lib/safe-area';
import { colors } from '../lib/theme';

type TabId = 'explore' | 'search' | 'saved' | 'account';

const TABS: { id: TabId; label: string; icon: keyof typeof Ionicons.glyphMap; iconActive: keyof typeof Ionicons.glyphMap; href: string }[] = [
  { id: 'explore', label: 'Explore', icon: 'compass-outline', iconActive: 'compass', href: '/(tabs)/home' },
  { id: 'search', label: 'Search', icon: 'search-outline', iconActive: 'search', href: '/(tabs)/search' },
  { id: 'saved', label: 'Saved', icon: 'heart-outline', iconActive: 'heart', href: '/(tabs)/saved' },
  { id: 'account', label: 'Account', icon: 'person-outline', iconActive: 'person', href: '/(tabs)/profile' },
];

/** Paths that already render the native tab bar (or must stay chrome-free). */
const HIDE_EXACT = new Set([
  '/',
  '/home',
  '/search',
  '/saved',
  '/profile',
  '/admin',
  '/dashboard',
  '/dashboard/claims',
  '/dashboard/profile',
  '/listings',
  '/payment-complete',
  '/expo-development-client',
  '/+not-found',
]);
const HIDE_PREFIXES = ['/auth'];

function activeTab(pathname: string): TabId {
  const seg = pathname.split('/').filter(Boolean)[0] ?? '';
  if (seg === 'search') return 'search';
  if (seg === 'saved') return 'saved';
  if (seg === 'dashboard' || seg === 'admin' || seg === 'settings' || seg === 'messages' || seg === 'profile') {
    return 'account';
  }
  return 'explore';
}

/** Persistent bottom nav shown on stack screens so the app's tabs are always reachable. */
export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { bottom: insetBottom } = useAppSafeArea();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (
    keyboardOpen ||
    HIDE_EXACT.has(pathname) ||
    HIDE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    return null;
  }

  const active = activeTab(pathname);
  const bottom = Math.max(insetBottom, Platform.OS === 'android' ? 16 : 8);

  return (
    <View style={[styles.bar, { paddingBottom: bottom, height: 56 + bottom }]}>
      {TABS.map((t) => {
        const focused = t.id === active;
        return (
          <Pressable
            key={t.id}
            style={styles.item}
            onPress={() => router.navigate(t.href)}
            accessibilityRole="button"
            accessibilityLabel={t.label}
          >
            <Ionicons
              name={focused ? t.iconActive : t.icon}
              size={24}
              color={focused ? colors.primary : colors.faint}
            />
            <Text style={[styles.label, focused && styles.labelActive]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  label: { fontSize: 11, fontWeight: '600', color: colors.faint, marginTop: 2 },
  labelActive: { color: colors.primary },
});
