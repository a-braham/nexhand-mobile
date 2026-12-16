import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';

import { Button, Input, Label, Screen } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { normalizePhone } from '@/lib/phone';

export default function PhoneScreen() {
  const { requestCode } = useAuth();
  const { t } = useI18n();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const phone = normalizePhone(input);
    if (!phone) {
      setError(t('auth.phone.invalid'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await requestCode(phone);
      router.push({
        pathname: '/code',
        params: {
          phone: res.phone,
          retryAfter: String(res.retry_after),
          ...(res.dev_code ? { devCode: res.dev_code } : {}),
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <Label variant="title" style={styles.brand}>
          {t('app.name')}
        </Label>
        <Label variant="muted">{t('app.tagline')}</Label>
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
          onSubmitEditing={submit}
          returnKeyType="send"
        />
        {error ? <Label variant="error">{error}</Label> : null}
        <Button title={t('auth.phone.submit')} onPress={submit} loading={loading} disabled={!input.trim()} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  brand: { color: Colors.brand, marginTop: 32 },
  heading: { marginTop: 24 },
});
