import { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Image, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../../contexts/AuthContext';
import { apiFetch, getApiUrl } from '../../../lib/api';

type UserMe = {
  name?: string;
  email?: string;
  phone?: string;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  dateOfBirth?: string | null;
  address?: string | null;
  companyPosition?: string | null;
  role?: string;
  phoneVerifiedAt?: string | null;
  identityVerifiedAt?: string | null;
  livenessVerifiedAt?: string | null;
  termsAcceptedAt?: string | null;
  privacyAcceptedAt?: string | null;
};

const ID_TYPES = [
  { value: 'drivers_license', label: "Driver's License" },
  { value: 'national_id', label: 'National ID card' },
  { value: 'voters_card', label: "Voter's Card" },
  { value: 'international_passport', label: 'International passport' },
] as const;

const TEAL = '#0d9488';
const SLATE_600 = '#475569';
const SLATE_900 = '#0f172a';

export default function DashboardProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, token, signOut } = useAuth();
  const [me, setMe] = useState<UserMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [phoneSending, setPhoneSending] = useState(false);
  const [codeConfirming, setCodeConfirming] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState<string | null>(null);
  const [step, setStep] = useState<'idle' | 'code'>('idle');
  const [editing, setEditing] = useState(false);
  const [fFirst, setFFirst] = useState('');
  const [fLast, setFLast] = useState('');
  const [fMiddle, setFMiddle] = useState('');
  const [fDob, setFDob] = useState('');
  const [fAddress, setFAddress] = useState('');
  const [fPosition, setFPosition] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [acceptingLegal, setAcceptingLegal] = useState(false);
  const [idType, setIdType] = useState<string>('national_id');
  const [idFront, setIdFront] = useState<string | null>(null);
  const [idBack, setIdBack] = useState<string | null>(null);
  const [idExpiry, setIdExpiry] = useState('');
  const [idSubmitting, setIdSubmitting] = useState(false);
  const [livenessBusy, setLivenessBusy] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    fetch(getApiUrl('me'), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setMe(data);
          setPhone(data.phone || '');
        }
      })
      .catch(() => setMe(null))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const sendOtp = () => {
    if (!token || !phone.trim()) return;
    setPhoneMessage(null);
    setPhoneSending(true);
    fetch(getApiUrl('me/verify-phone'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ phone: phone.trim() }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setPhoneMessage(d.error);
        } else {
          setStep('code');
          setPhoneMessage('Code sent. Enter it below.');
        }
      })
      .catch(() => setPhoneMessage('Failed to send code'))
      .finally(() => setPhoneSending(false));
  };

  const confirmCode = () => {
    if (!token || !code.trim()) return;
    setPhoneMessage(null);
    setCodeConfirming(true);
    fetch(getApiUrl('me/confirm-phone'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code: code.trim() }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setPhoneMessage(d.error);
        } else {
          setStep('idle');
          setCode('');
          load();
          setPhoneMessage('Phone verified.');
        }
      })
      .catch(() => setPhoneMessage('Verification failed'))
      .finally(() => setCodeConfirming(false));
  };

  const startEditing = () => {
    setFFirst(me?.firstName || '');
    setFLast(me?.lastName || '');
    setFMiddle(me?.middleName || '');
    setFDob(me?.dateOfBirth || '');
    setFAddress(me?.address || '');
    setFPosition(me?.companyPosition || '');
    setEditing(true);
  };

  const saveProfile = async () => {
    if (!token) return;
    setSavingProfile(true);
    try {
      const res = await apiFetch('me', {
        method: 'PATCH',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: fFirst.trim() || null,
          lastName: fLast.trim() || null,
          middleName: fMiddle.trim() || null,
          dateOfBirth: fDob.trim() || null,
          address: fAddress.trim() || null,
          companyPosition: fPosition.trim() || null,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Could not save', d?.error || 'Try again.');
      setEditing(false);
      load();
    } finally {
      setSavingProfile(false);
    }
  };

  const acceptLegal = async () => {
    if (!token) return;
    setAcceptingLegal(true);
    try {
      await apiFetch('me/accept-legal', { method: 'POST', token });
      load();
    } finally {
      setAcceptingLegal(false);
    }
  };

  const pickIdImage = async (side: 'front' | 'back') => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return Alert.alert('Permission needed', 'Allow photo access to upload your ID.');
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
    if (result.canceled || !result.assets[0]) return;
    if (side === 'front') setIdFront(result.assets[0].uri);
    else setIdBack(result.assets[0].uri);
  };

  const submitId = async () => {
    if (!token) return;
    if (!idFront || !idBack) return Alert.alert('Add photos of the front and back of your ID.');
    if (!fFirst.trim() || !fLast.trim() || !fDob.trim()) {
      return Alert.alert('Missing details', 'Enter your first name, last name and date of birth (YYYY-MM-DD) above.');
    }
    setIdSubmitting(true);
    try {
      const formData = new FormData();
      (formData as any).append('idFront', { uri: idFront, type: 'image/jpeg', name: 'id-front.jpg' });
      (formData as any).append('idBack', { uri: idBack, type: 'image/jpeg', name: 'id-back.jpg' });
      formData.append('idType', idType);
      if (idExpiry.trim()) formData.append('expiryDate', idExpiry.trim());
      formData.append('firstName', fFirst.trim());
      if (fMiddle.trim()) formData.append('middleName', fMiddle.trim());
      formData.append('lastName', fLast.trim());
      formData.append('dateOfBirth', fDob.trim());
      const res = await fetch(getApiUrl('me/id-consent'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('ID verification failed', d?.error || 'Try again.');
      Alert.alert('Submitted', d?.message || 'ID submitted. You can proceed to liveness.');
      setIdFront(null);
      setIdBack(null);
      load();
    } finally {
      setIdSubmitting(false);
    }
  };

  const captureLiveness = async () => {
    if (!token) return;
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') return Alert.alert('Permission needed', 'Allow camera access for the liveness selfie.');
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.8,
      cameraType: ImagePicker.CameraType.front,
    });
    if (result.canceled || !result.assets[0]) return;
    setLivenessBusy(true);
    try {
      const asset = result.assets[0];
      const formData = new FormData();
      (formData as any).append('file', {
        uri: asset.uri,
        type: asset.mimeType || 'image/jpeg',
        name: 'liveness.jpg',
      });
      formData.append('folder', 'liveness');
      const up = await fetch(getApiUrl('upload'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const d = await up.json().catch(() => ({}));
      if (!up.ok || !d?.url) return Alert.alert('Upload failed', d?.error || 'Try again.');
      const res = await apiFetch('me/liveness', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: d.url }),
      });
      const lr = await res.json().catch(() => ({}));
      if (!res.ok) return Alert.alert('Liveness failed', lr?.error || 'Try again.');
      Alert.alert('Done', 'Liveness verification submitted.');
      load();
    } finally {
      setLivenessBusy(false);
    }
  };

  const topPad = (insets.top || 0) + 12;

  if (!token) {
    return (
      <View style={[styles.center, { paddingTop: topPad }]}>
        <Pressable onPress={() => router.back()}><Text style={styles.backText}>← Back</Text></Pressable>
        <Text style={styles.msg}>Sign in to view profile.</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: topPad }]}>
        <Pressable onPress={() => router.back()}><Text style={styles.backText}>← Back</Text></Pressable>
        <ActivityIndicator size="large" color={TEAL} style={styles.loader} />
      </View>
    );
  }

  const phoneVerified = !!me?.phoneVerifiedAt;
  const identityVerified = !!me?.identityVerifiedAt;
  const livenessVerified = !!me?.livenessVerifiedAt;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.container, { paddingTop: topPad }]}>
      <Pressable onPress={() => router.back()} style={styles.backWrap}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>

      <Text style={styles.title}>Profile & Verification</Text>

      {me && (!me.termsAcceptedAt || !me.privacyAcceptedAt) ? (
        <View style={[styles.card, styles.legalCard]}>
          <Text style={styles.legalText}>
            Please accept our <Text style={styles.legalLink} onPress={() => router.push('/legal/terms')}>Terms</Text> and{' '}
            <Text style={styles.legalLink} onPress={() => router.push('/legal/privacy')}>Privacy Policy</Text> to continue.
          </Text>
          <Pressable style={styles.primaryBtn} onPress={acceptLegal} disabled={acceptingLegal}>
            {acceptingLegal ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Accept</Text>}
          </Pressable>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.label}>Details</Text>
          {!identityVerified && (
            <Pressable onPress={() => (editing ? setEditing(false) : startEditing())}>
              <Text style={styles.editLink}>{editing ? 'Cancel' : 'Edit'}</Text>
            </Pressable>
          )}
        </View>
        {editing ? (
          <>
            <Text style={styles.fieldLabel}>First name</Text>
            <TextInput style={styles.input} value={fFirst} onChangeText={setFFirst} placeholderTextColor={SLATE_600} />
            <Text style={styles.fieldLabel}>Middle name (optional)</Text>
            <TextInput style={styles.input} value={fMiddle} onChangeText={setFMiddle} placeholderTextColor={SLATE_600} />
            <Text style={styles.fieldLabel}>Last name</Text>
            <TextInput style={styles.input} value={fLast} onChangeText={setFLast} placeholderTextColor={SLATE_600} />
            <Text style={styles.fieldLabel}>Date of birth (YYYY-MM-DD)</Text>
            <TextInput style={styles.input} value={fDob} onChangeText={setFDob} placeholder="1990-01-31" placeholderTextColor={SLATE_600} autoCapitalize="none" />
            <Text style={styles.fieldLabel}>Address</Text>
            <TextInput style={styles.input} value={fAddress} onChangeText={setFAddress} placeholderTextColor={SLATE_600} />
            {(me?.role === 'registered_agent' || me?.role === 'registered_developer') && (
              <>
                <Text style={styles.fieldLabel}>Company position</Text>
                <TextInput style={styles.input} value={fPosition} onChangeText={setFPosition} placeholderTextColor={SLATE_600} />
              </>
            )}
            <Pressable style={styles.primaryBtn} onPress={saveProfile} disabled={savingProfile}>
              {savingProfile ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Save</Text>}
            </Pressable>
            <Text style={styles.hint}>Name and date of birth are locked after ID verification.</Text>
          </>
        ) : (
          <>
            <Text style={styles.value}>{me?.name || user?.name || '—'}</Text>
            {!!me?.dateOfBirth && <Text style={styles.hint}>DOB: {me.dateOfBirth}</Text>}
            {!!me?.address && <Text style={styles.hint}>{me.address}</Text>}
            {!!me?.companyPosition && <Text style={styles.hint}>{me.companyPosition}</Text>}
          </>
        )}
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Email</Text>
        <Text style={styles.value}>{me?.email || user?.email || '—'}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Phone</Text>
        {phoneVerified ? (
          <Text style={[styles.value, styles.verified]}>✓ {me?.phone || phone || '—'} (verified)</Text>
        ) : (
          <>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. 08012345678"
              placeholderTextColor={SLATE_600}
              keyboardType="phone-pad"
              editable={step === 'idle'}
            />
            {step === 'idle' ? (
              <Pressable style={styles.primaryBtn} onPress={sendOtp} disabled={phoneSending || !phone.trim()}>
                {phoneSending ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Send verification code</Text>}
              </Pressable>
            ) : (
              <>
                <TextInput
                  style={[styles.input, { marginTop: 8 }]}
                  value={code}
                  onChangeText={setCode}
                  placeholder="Enter 6-digit code"
                  placeholderTextColor={SLATE_600}
                  keyboardType="number-pad"
                  maxLength={6}
                />
                <Pressable style={styles.primaryBtn} onPress={confirmCode} disabled={codeConfirming || code.length < 4}>
                  {codeConfirming ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Confirm code</Text>}
                </Pressable>
                <Pressable onPress={() => { setStep('idle'); setCode(''); setPhoneMessage(null); }}>
                  <Text style={styles.linkText}>Use a different number</Text>
                </Pressable>
              </>
            )}
            {phoneMessage ? <Text style={styles.message}>{phoneMessage}</Text> : null}
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>ID verification</Text>
        <Text style={styles.value}>{identityVerified ? '✓ Verified' : 'Not verified'}</Text>
        {!identityVerified && (
          <>
            <Text style={styles.hint}>Fill in your details above, then upload photos of your ID.</Text>
            <Text style={styles.fieldLabel}>ID type</Text>
            <View style={styles.pillRow}>
              {ID_TYPES.map((t) => (
                <Pressable key={t.value} style={[styles.pill, idType === t.value && styles.pillActive]} onPress={() => setIdType(t.value)}>
                  <Text style={[styles.pillText, idType === t.value && styles.pillTextActive]}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>Expiry date (YYYY-MM-DD, if shown on the ID)</Text>
            <TextInput style={styles.input} value={idExpiry} onChangeText={setIdExpiry} placeholder="2030-12-31" placeholderTextColor={SLATE_600} autoCapitalize="none" />
            <View style={styles.idRow}>
              <Pressable style={styles.idBox} onPress={() => pickIdImage('front')}>
                {idFront ? <Image source={{ uri: idFront }} style={styles.idImg} /> : <Text style={styles.idBoxText}>+ Front</Text>}
              </Pressable>
              <Pressable style={styles.idBox} onPress={() => pickIdImage('back')}>
                {idBack ? <Image source={{ uri: idBack }} style={styles.idImg} /> : <Text style={styles.idBoxText}>+ Back</Text>}
              </Pressable>
            </View>
            <Pressable
              style={[styles.primaryBtn, (idSubmitting || !idFront || !idBack) && styles.disabled]}
              onPress={submitId}
              disabled={idSubmitting || !idFront || !idBack}
            >
              {idSubmitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Submit ID</Text>}
            </Pressable>
          </>
        )}
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Liveness check</Text>
        <Text style={styles.value}>{livenessVerified ? '✓ Verified' : 'Not verified'}</Text>
        {!livenessVerified && (
          <>
            <Text style={styles.hint}>
              {identityVerified
                ? 'Take a selfie to match your ID photo.'
                : 'Complete ID verification first.'}
            </Text>
            {identityVerified && (
              <Pressable style={[styles.primaryBtn, livenessBusy && styles.disabled]} onPress={captureLiveness} disabled={livenessBusy}>
                {livenessBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>Take selfie</Text>}
              </Pressable>
            )}
          </>
        )}
      </View>

      <Pressable style={styles.signOutBtn} onPress={() => signOut()}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: '#f8fafc' },
  msg: { fontSize: 16, color: SLATE_600, textAlign: 'center', marginTop: 24 },
  container: { padding: 20, backgroundColor: '#f8fafc' },
  backWrap: { marginBottom: 16 },
  backText: { fontSize: 16, color: TEAL, fontWeight: '600' },
  loader: { marginTop: 24 },
  scroll: { flex: 1 },
  title: { fontSize: 22, fontWeight: '700', color: SLATE_900, marginBottom: 20 },
  card: { backgroundColor: '#fff', padding: 18, borderRadius: 16, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  label: { fontSize: 12, color: SLATE_600, textTransform: 'uppercase', marginBottom: 6 },
  value: { fontSize: 17, fontWeight: '600', color: SLATE_900 },
  verified: { color: '#0f766e' },
  input: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 14, fontSize: 16, color: SLATE_900 },
  primaryBtn: { backgroundColor: TEAL, paddingVertical: 14, borderRadius: 12, alignItems: 'center', marginTop: 12 },
  primaryBtnText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  linkText: { fontSize: 14, color: TEAL, marginTop: 12 },
  message: { fontSize: 14, color: '#dc2626', marginTop: 8 },
  hint: { fontSize: 13, color: SLATE_600, marginTop: 6 },
  signOutBtn: { marginTop: 24, padding: 16, alignItems: 'center' },
  signOutText: { fontSize: 16, color: '#dc2626', fontWeight: '500' },
  legalCard: { borderColor: '#fbbf24', backgroundColor: '#fffbeb' },
  legalText: { fontSize: 14, color: SLATE_900, lineHeight: 20 },
  legalLink: { color: TEAL, fontWeight: '600', textDecorationLine: 'underline' },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  editLink: { fontSize: 14, fontWeight: '600', color: TEAL },
  fieldLabel: { fontSize: 12, color: SLATE_600, marginTop: 10, marginBottom: 4 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  pillActive: { backgroundColor: TEAL, borderColor: TEAL },
  pillText: { fontSize: 13, fontWeight: '500', color: '#334155' },
  pillTextActive: { color: '#fff' },
  idRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  idBox: { flex: 1, height: 90, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', overflow: 'hidden' },
  idBoxText: { fontSize: 14, color: TEAL, fontWeight: '600' },
  idImg: { width: '100%', height: '100%' },
  disabled: { opacity: 0.6 },
});
