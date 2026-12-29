import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';

import { Avatar, Segmented } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { LOCALES, useI18n } from '@/lib/i18n';
import { normalizePhone } from '@/lib/phone';
import { cancelPendingLogin } from '@/lib/require-login';
import { makeStyles, useColors } from '@/lib/theme';
import type { Locale } from '@/lib/types';
import { compressPhoto, uploadImage } from '@/lib/upload';

const CODE_LENGTH = 6;

/** +250788123456 → "+250 78• ••• 456": enough to recognise your own number on a shared screen. */
function maskPhone(e164: string): string {
  const m = /^\+250(\d{2})\d(\d{3})(\d{3})$/.exec(e164);
  return m ? `+250 ${m[1]}• ••• ${m[3]}` : e164;
}

/** The number as typed after the +250 prefix ("788 123 456"), or with a leading 0 or the country code. */
function toE164(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  return normalizePhone(digits) ?? (/^7\d{8}$/.test(digits) ? normalizePhone(`0${digits}`) : null);
}

/**
 * Log in or sign up with phone + SMS code (`Phone Entry`, `Verify Code`, `Create Profile`). Shown as a modal over
 * the screen that asked for it (guests browse freely), so closing it — or logging in — returns there.
 * New accounts (or accounts without a name) get the name step; the code creates the account (DESIGN-REVIEW §2).
 */
export default function LoginScreen() {
  const styles = useStyles();
  const { user, requestCode, verifyCode } = useAuth();
  const { t } = useI18n();
  // Someone already logged in who opens /login (e.g. a stale link) goes home.
  const [alreadyIn] = useState(() => !!user);
  const succeeded = useRef(false);

  const [step, setStep] = useState<'phone' | 'code' | 'profile'>('phone');
  const [input, setInput] = useState('');
  const [phone, setPhone] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(
    () => () => {
      if (!succeeded.current) cancelPendingLogin();
    },
    []
  );

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  if (alreadyIn) return <Redirect href="/" />;

  const finish = () => {
    succeeded.current = true;
    // Back to where the user was; a pending action (e.g. "Message seller") runs there.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const send = async (target: string) => {
    const res = await requestCode(target);
    setPhone(res.phone);
    setResendIn(res.retry_after);
    setDevCode(res.dev_code ?? undefined);
  };

  const submitPhone = async () => {
    const normalized = toE164(input);
    if (!normalized) {
      setError(t('auth.phone.invalid'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await send(normalized);
      setCode('');
      setStep('code');
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (value = code) => {
    if (value.length !== CODE_LENGTH || loading) return;
    setError(null);
    setLoading(true);
    try {
      const tokens = await verifyCode(phone, value);
      setLoading(false);
      if (tokens.is_new_user || !tokens.user.name) setStep('profile');
      else finish();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'otp_invalid' ? t('auth.code.wrong') : errorMessage(t, e));
      if (e instanceof ApiError && e.code === 'otp_too_many_attempts') setCode('');
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      await send(phone);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  };

  const title =
    step === 'phone' ? t('auth.loginOrSignUp') : step === 'code' ? t('auth.code.screen') : t('auth.step', { n: 2, total: 2 });

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title, headerTitleStyle: styles.headerTitle }} />
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step === 'phone' ? (
          <>
            <Label variant="title">{t('auth.phone.heading')}</Label>
            <Label variant="muted">{t('auth.phone.why', { digits: CODE_LENGTH })}</Label>
            <Label style={styles.fieldLabel}>{t('auth.phone.label')}</Label>
            <View style={styles.phoneRow}>
              <View style={styles.prefix} accessibilityLabel={t('auth.phone.country')}>
                <View style={styles.flag} />
                <Label style={styles.prefixText}>+250</Label>
              </View>
              <Input
                value={input}
                onChangeText={setInput}
                placeholder={t('auth.phone.placeholderLocal')}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                autoFocus
                onSubmitEditing={submitPhone}
                returnKeyType="send"
                accessibilityLabel={t('auth.phone.label')}
                style={styles.phoneInput}
              />
            </View>
            {error ? <Label variant="error">{error}</Label> : null}
            <Button title={t('auth.phone.submit')} onPress={submitPhone} loading={loading} disabled={!input.trim()} />
            <Label variant="small">{t('auth.terms')}</Label>
          </>
        ) : step === 'code' ? (
          <>
            <Label variant="title">{t('auth.code.heading', { digits: CODE_LENGTH })}</Label>
            <Label variant="muted">{t('auth.code.sentBySms', { phone: maskPhone(phone) })}</Label>
            {devCode ? (
              <View style={styles.devHint}>
                <Label>{t('auth.code.devHint', { code: devCode })}</Label>
              </View>
            ) : null}
            <Label style={styles.fieldLabel}>{t('auth.code.label')}</Label>
            <CodeBoxes
              value={code}
              onChange={(value) => {
                setCode(value);
                if (value.length === CODE_LENGTH) submitCode(value);
              }}
              label={t('auth.code.label')}
            />
            <View style={styles.codeMeta}>
              {resendIn > 0 ? (
                <Label variant="small">{t('auth.code.resendTimer', { time: formatSeconds(resendIn) })}</Label>
              ) : (
                <Pressable accessibilityRole="button" onPress={resend} hitSlop={10}>
                  <Label style={styles.link}>{t('auth.code.resend')}</Label>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => {
                  setError(null);
                  setStep('phone');
                }}>
                <Label style={styles.link}>{t('auth.code.wrongNumber')}</Label>
              </Pressable>
            </View>
            {error ? <Label variant="error">{error}</Label> : null}
            <Button
              title={t('auth.code.submit')}
              onPress={() => submitCode()}
              loading={loading}
              disabled={code.length !== CODE_LENGTH}
            />
          </>
        ) : (
          <ProfileStep onDone={finish} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function formatSeconds(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * One labelled input (SMS autofill and paste work), drawn as boxes (DESIGN-BRIEF §7). The real TextInput sits on
 * top of the boxes, transparent, so taps, paste and screen readers all reach it.
 */
export function CodeBoxes({
  value,
  onChange,
  label,
  length = CODE_LENGTH,
  error = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  length?: number;
  error?: boolean;
}) {
  const styles = useStyles();
  const [focused, setFocused] = useState(true);
  return (
    <View style={styles.boxes}>
      {Array.from({ length }, (_, i) => {
        const active = focused && (i === value.length || (i === length - 1 && value.length === length));
        return (
          <View
            key={i}
            style={[styles.box, i < value.length && styles.boxFilled, active && styles.boxActive, error && styles.boxError]}>
            <Label style={styles.boxText}>{value[i] ?? ''}</Label>
          </View>
        );
      })}
      <TextInput
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        caretHidden
        accessibilityLabel={label}
        style={styles.hiddenInput}
      />
    </View>
  );
}

/** `Create Profile`: name (required), optional photo, language, terms. */
function ProfileStep({ onDone }: { onDone: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, locale } = useI18n();
  const { user, updateMe } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [lang, setLang] = useState<Locale>(locale);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickPhoto = async () => {
    setError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(t('profile.photoPermission'));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      setUploading(true);
      const small = await compressPhoto(asset.uri, asset.width, asset.height, 512);
      const url = await uploadImage(small.uri, 'avatar', 'image/jpeg');
      await updateMe({ avatar_url: url });
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateMe({ name: name.trim(), locale: lang });
      onDone();
    } catch (e) {
      setError(errorMessage(t, e));
      setBusy(false);
    }
  };

  return (
    <>
      <Label variant="title">{t('auth.profile.heading')}</Label>
      <Label variant="muted">{t('auth.profile.why')}</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('profile.changePhoto')}
        onPress={pickPhoto}
        disabled={uploading}
        style={styles.photoWrap}>
        {user?.avatar_url ? (
          <Avatar uri={user.avatar_url} name={name} size={112} />
        ) : (
          <View style={styles.photoEmpty}>
            <Ionicons name={uploading ? 'hourglass-outline' : 'camera-outline'} size={32} color={colors.warning} />
          </View>
        )}
      </Pressable>
      <Label style={styles.fieldLabel}>{t('auth.profile.name')}</Label>
      <Input
        value={name}
        onChangeText={setName}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        accessibilityLabel={t('auth.profile.name')}
      />
      <Label style={styles.fieldLabel}>{t('auth.profile.language')}</Label>
      <Segmented
        value={lang}
        options={LOCALES.map((l) => ({ value: l.value, label: l.label }))}
        onChange={setLang}
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        onPress={() => setAgreed((a) => !a)}
        style={styles.agree}>
        <View style={[styles.check, agreed && styles.checkOn]}>
          {agreed ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
        </View>
        <Label variant="small" style={styles.flex}>
          {t('auth.profile.agree')}
        </Label>
      </Pressable>
      {error ? <Label variant="error">{error}</Label> : null}
      <Button
        title={t('auth.profile.submit')}
        onPress={submit}
        loading={busy}
        disabled={!agreed || name.trim().length < 2}
      />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  headerTitle: { color: c.inkMuted, fontWeight: '600', fontSize: 16 },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: c.inkMuted, marginBottom: -Spacing.sm },
  phoneRow: { flexDirection: 'row', gap: Spacing.sm },
  prefix: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    minHeight: 56,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  flag: { width: 20, height: 20, borderRadius: 10, backgroundColor: c.success },
  prefixText: { fontSize: 17, fontWeight: '700' },
  phoneInput: { flex: 1, minHeight: 56, fontSize: 18, borderColor: c.primary, borderWidth: 1.5 },
  link: { color: c.primary, fontWeight: '700', fontSize: 15 },
  codeMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  boxes: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'space-between' },
  box: {
    flex: 1,
    maxWidth: 56,
    aspectRatio: 0.85,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: { borderColor: c.primary, borderWidth: 1.5 },
  boxActive: { borderColor: c.primary, borderWidth: 2 },
  boxError: { borderColor: c.danger },
  boxText: { fontSize: 24, fontWeight: '800' },
  hiddenInput: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent' },
  devHint: { backgroundColor: c.primarySoft, borderRadius: Radius.sm, padding: Spacing.sm },
  photoWrap: { alignSelf: 'center', marginVertical: Spacing.sm },
  photoEmpty: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: c.accent,
    backgroundColor: c.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agree: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 44 },
  check: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: c.primary, borderColor: c.primary },
}));
