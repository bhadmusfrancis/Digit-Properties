import 'react-native-gesture-handler';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { AuthProvider } from '../contexts/AuthContext';
import { SavedProvider } from '../contexts/SavedContext';
import { BottomNav } from '../components/BottomNav';
import { Snowfall } from '../components/festive/Snowfall';
import { colors } from '../lib/theme';
import { useApplyOtaUpdate } from '../lib/apply-ota-update';

export default function RootLayout() {
  useApplyOtaUpdate();
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AuthProvider>
        <SavedProvider>
          <StatusBar style="dark" translucent />
          <View style={{ flex: 1 }}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.bg },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="listings/index" />
            <Stack.Screen name="listings/new" />
            <Stack.Screen name="listings/[id]" />
            <Stack.Screen name="listings/[id]/edit" />
            <Stack.Screen name="messages/index" />
            <Stack.Screen name="messages/[conversationId]" />
            <Stack.Screen name="messages/listing/[listingId]" />
            <Stack.Screen name="auth/signin" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="auth/signup" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="auth/forgot-password" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="auth/reset-password" options={{ animation: 'slide_from_bottom' }} />
            <Stack.Screen name="auth/verify-required" />
            <Stack.Screen name="auth/verify-email" />
            <Stack.Screen name="auth/oauth" options={{ animation: 'fade' }} />
            <Stack.Screen name="legal/terms" />
            <Stack.Screen name="legal/privacy" />
            <Stack.Screen name="support/index" />
            <Stack.Screen name="about" />
            <Stack.Screen name="dashboard/claims" />
            <Stack.Screen name="dashboard/offers" />
            <Stack.Screen name="dashboard/alerts" />
            <Stack.Screen name="dashboard/payments" />
            <Stack.Screen name="dashboard/plans" />
            <Stack.Screen name="dashboard/boost" />
            <Stack.Screen name="dashboard/ads/index" />
            <Stack.Screen name="dashboard/ads/new" />
            <Stack.Screen name="dashboard/apply" />
            <Stack.Screen name="dashboard/import" />
            <Stack.Screen name="authors/[id]" />
            <Stack.Screen name="payment-complete" />
            <Stack.Screen name="admin/users" />
            <Stack.Screen name="admin/users/[id]/edit" />
            <Stack.Screen name="admin/listings" />
            <Stack.Screen name="admin/claims" />
            <Stack.Screen name="admin/verification" />
            <Stack.Screen name="admin/ads" />
            <Stack.Screen name="admin/coupons" />
            <Stack.Screen name="admin/analytics" />
            <Stack.Screen name="admin/emails" />
            <Stack.Screen name="admin/config" />
            <Stack.Screen name="admin/trends/index" />
            <Stack.Screen name="admin/trends/new" />
            <Stack.Screen name="admin/trends/[id]" />
            <Stack.Screen name="trends/index" />
            <Stack.Screen name="trends/[slug]" />
            <Stack.Screen name="settings/delete-account" />
          </Stack>
          <BottomNav />
          <Snowfall />
          </View>
        </SavedProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
