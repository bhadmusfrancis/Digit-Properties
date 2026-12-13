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
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getApiUrl } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { colors, radius } from '../../lib/theme';
import { useAppSafeArea } from '../../lib/safe-area';

const MAX_MESSAGE = 1000;
const CONTACT_EMAIL = 'contact@digitproperties.com';

const OFFICES = [
  { city: 'Lagos', address: '3 Atorilaye Street, off Mabinuori Street, Express View Estate, OPIC, Lagos.' },
  { city: 'Ibadan', address: 'No 80, Ososami Road, off Ring Road, Ibadan.' },
  { city: 'Delta', address: 'No 48, Brighthope Street, off Airport Road, Ugboroke, Warri, Delta State.' },
];

export default function SupportScreen() {
  const router = useRouter();
  const { top: insetTop, bottom: insetBottom } = useAppSafeArea();
  const { user, token } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async () => {
    setErrorMessage('');
    if (name.trim().length < 2) {
      setStatus('error');
      setErrorMessage('Enter your name');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setStatus('error');
      setErrorMessage('Enter a valid email address');
      return;
    }
    if (subject.trim().length < 2) {
      setStatus('error');
      setErrorMessage('Enter a subject');
      return;
    }
    if (message.trim().length < 5) {
      setStatus('error');
      setErrorMessage('Message must be at least 5 characters');
      return;
    }
    setStatus('sending');
    try {
      const res = await fetch(getApiUrl('contact'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && (data as { success?: boolean }).success) {
        setStatus('sent');
        setSubject('');
        setMessage('');
      } else {
        setStatus('error');
        setErrorMessage((data as { error?: string }).error || 'Something went wrong. Please try again.');
      }
    } catch {
      setStatus('error');
      setErrorMessage('Network error');
    }
  };

  return (
    <SafeAreaView style={styles.flex} edges={['left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ paddingTop: insetTop + 8, paddingBottom: Math.max(insetBottom, 32) }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.bar}>
            <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back}>
              <Ionicons name="chevron-back" size={24} color={colors.ink} />
            </Pressable>
          </View>

          <View style={styles.head}>
            <Text style={styles.title}>Contact us</Text>
            <Text style={styles.sub}>
              Send us a message and we&apos;ll get back to you as soon as we can. You can also email us directly at{' '}
              <Text style={styles.mailLink} onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}>
                {CONTACT_EMAIL}
              </Text>
              .
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor={colors.faint}
              autoCapitalize="words"
              editable={status !== 'sending'}
            />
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
            <Text style={styles.label}>Subject</Text>
            <TextInput
              style={styles.input}
              value={subject}
              onChangeText={setSubject}
              placeholder="How can we help?"
              placeholderTextColor={colors.faint}
              editable={status !== 'sending'}
            />
            <Text style={styles.label}>Message</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={message}
              onChangeText={setMessage}
              placeholder="Write your message…"
              placeholderTextColor={colors.faint}
              multiline
              maxLength={MAX_MESSAGE}
              editable={status !== 'sending'}
            />
            <Text style={styles.counter}>
              {message.length}/{MAX_MESSAGE} characters
            </Text>

            {status === 'sent' ? (
              <View style={styles.sentBox}>
                <Ionicons name="checkmark-circle" size={20} color={colors.primaryDark} />
                <Text style={styles.sentText}>Message sent. We&apos;ll be in touch.</Text>
              </View>
            ) : null}
            {status === 'error' && errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}

            <Pressable
              style={[styles.button, status === 'sending' && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={status === 'sending'}
            >
              {status === 'sending' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Send message</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.officesCard}>
            <Text style={styles.officesTitle}>Find us</Text>
            <Text style={styles.officesSub}>Visit our offices across Nigeria</Text>
            {OFFICES.map((o) => (
              <View key={o.city} style={styles.officeRow}>
                <View style={styles.officeIcon}>
                  <Ionicons name="location-outline" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.officeCity}>{o.city}</Text>
                  <Text style={styles.officeAddress}>{o.address}</Text>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  bar: { paddingHorizontal: 16, paddingBottom: 4 },
  back: { alignSelf: 'flex-start', padding: 4 },
  head: { paddingHorizontal: 24, marginTop: 8 },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  sub: { fontSize: 15, color: colors.muted, marginTop: 8, lineHeight: 22 },
  mailLink: { color: colors.primary, fontWeight: '600' },
  form: { paddingHorizontal: 24, marginTop: 20 },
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
  textarea: { minHeight: 120, textAlignVertical: 'top', marginBottom: 6 },
  counter: { fontSize: 12, color: colors.faint, marginBottom: 14 },
  error: { color: colors.danger, fontSize: 14, marginBottom: 12 },
  sentBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 12,
  },
  sentText: { flex: 1, fontSize: 14, color: colors.primaryDark, fontWeight: '600' },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  officesCard: {
    marginHorizontal: 20,
    marginTop: 28,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
  },
  officesTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  officesSub: { fontSize: 13, color: colors.muted, marginTop: 2, marginBottom: 14 },
  officeRow: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  officeIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  officeCity: { fontSize: 13, fontWeight: '700', color: colors.primaryDark, textTransform: 'uppercase', letterSpacing: 0.5 },
  officeAddress: { fontSize: 14, color: colors.body, lineHeight: 20, marginTop: 2 },
});
