import { Redirect, router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Button, Input, Label, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { cancelPendingLogin } from '@/lib/require-login';
import { makeStyles } from '@/lib/theme';

/**
 * Log in with phone + SMS code. Shown as a modal over the screen that asked for it
 * (guests browse freely), so closing it — or logging in — returns there.
 */
export default function LoginScreen() {
  const styles = useStyles();
  const { user, requestCode, verifyCode } = useAuth();
  const { t } = useI18n();
  // Someone already logged in who opens /login (e.g. a stale link) goes home.
  const [alreadyIn] = useState(() => !!user);
  const succeeded = useRef(false);

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [input, setInput] = useState('');
  const [phone, setPhone] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => () => {
    if (!succeeded.current) cancelPendingLogin();
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  if (alreadyIn) return <Redirect href="/" />;

  const send = async (target: string) => {
    const res = await requestCode(target);
    setPhone(res.phone);
    setResendIn(res.retry_after);
    setDevCode(res.dev_code ?? undefined);
  };

  const submitPhone = async () => {
    const normalized = normalizePhone(input);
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
      setError(e instanceof Error ? e.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async () => {
    if (code.length !== 6) return;
    setError(null);
    setLoading(true);
    try {
      await verifyCode(phone, code);
      succeeded.current = true;
      // Back to where the user was; a pending action (e.g. "Message seller") runs there.
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
      if (e instanceof ApiError && e.code === 'otp_too_many_attempts') setCode('');
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      await send(phone);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t('auth.title') }} />
      <Screen>
        {step === 'phone' ? (
          <>
            <Label variant="title" style={styles.brand}>
              {t('app.name')}
            </Label>
            <Label variant="muted">{t('auth.why')}</Label>
            <Label variant="subtitle" style={styles.heading}>
              {t('auth.phone.title')}
            </Label>
            <Label variant="muted">{t('auth.phone.hint')}</Label>
            <Input
              value={input}
              onChangeText={setInput}
              placeholder={t('auth.phone.placeholder')}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              autoFocus
              onSubmitEditing={submitPhone}
              returnKeyType="send"
              accessibilityLabel={t('auth.phone.title')}
            />
            {error ? <Label variant="error">{error}</Label> : null}
            <Button
              title={t('auth.phone.submit')}
              onPress={submitPhone}
              loading={loading}
              disabled={!input.trim()}
            />
          </>
        ) : (
          <>
            <Label variant="title" style={styles.heading}>
              {t('auth.code.title')}
            </Label>
            <Label variant="muted">{t('auth.code.sentTo', { phone: formatPhone(phone) })}</Label>
            {devCode ? (
              <View style={styles.devHint}>
                <Label>{t('auth.code.devHint', { code: devCode })}</Label>
              </View>
            ) : null}
            <Input
              value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={6}
              autoFocus
              onSubmitEditing={submitCode}
              style={styles.code}
              accessibilityLabel={t('auth.code.title')}
            />
            {error ? <Label variant="error">{error}</Label> : null}
            <Button
              title={t('auth.code.submit')}
              onPress={submitCode}
              loading={loading}
              disabled={code.length !== 6}
            />
            <Button
              variant="link"
              title={resendIn > 0 ? t('auth.code.resendIn', { seconds: resendIn }) : t('auth.code.resend')}
              onPress={resend}
              disabled={resendIn > 0}
            />
            <Button
              variant="link"
              title={t('auth.code.changeNumber')}
              onPress={() => {
                setError(null);
                setStep('phone');
              }}
            />
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1 },
  brand: { color: c.primary },
  heading: { marginTop: Spacing.md },
  code: { fontSize: 24, letterSpacing: 8, textAlign: 'center' },
  devHint: {
    backgroundColor: c.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
}));
