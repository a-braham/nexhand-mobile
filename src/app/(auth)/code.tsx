import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Button, Input, Label, Screen } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatPhone } from '@/lib/phone';

export default function CodeScreen() {
  const params = useLocalSearchParams<{ phone: string; retryAfter?: string; devCode?: string }>();
  const { verifyCode, requestCode } = useAuth();
  const { t } = useI18n();

  const phone = params.phone ?? '';
  const [devCode, setDevCode] = useState(params.devCode);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(Number(params.retryAfter ?? 60));

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const submit = async () => {
    if (code.length !== 6) return;
    setError(null);
    setLoading(true);
    try {
      // On success the auth guard swaps the (auth) group for the tabs.
      await verifyCode(phone, code);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
      if (e instanceof ApiError && e.code === 'otp_too_many_attempts') setCode('');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      const res = await requestCode(phone);
      setResendIn(res.retry_after);
      setDevCode(res.dev_code ?? undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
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
          onSubmitEditing={submit}
          style={styles.code}
        />
        {error ? <Label variant="error">{error}</Label> : null}
        <Button title={t('auth.code.submit')} onPress={submit} loading={loading} disabled={code.length !== 6} />
        <Button
          variant="link"
          title={resendIn > 0 ? t('auth.code.resendIn', { seconds: resendIn }) : t('auth.code.resend')}
          onPress={resend}
          disabled={resendIn > 0}
        />
        <Button variant="link" title={t('auth.code.changeNumber')} onPress={() => router.back()} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heading: { marginTop: 32 },
  code: { fontSize: 24, letterSpacing: 8, textAlign: 'center' },
  devHint: {
    backgroundColor: Colors.brandSoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
});
