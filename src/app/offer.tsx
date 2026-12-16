import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Button, Input, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { offers } from '@/lib/chat';
import { errorMessage } from '@/lib/errors';
import { formatRwf, parseRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/**
 * Make an offer on a negotiable item (`POST /v1/items/{id}/offers`): at most the asking
 * price, one pending offer per item, expires after 48 h. Opens the chat with the offer.
 */
export default function OfferScreen() {
  const params = useLocalSearchParams<{ itemId: string; price: string; title?: string; from?: string }>();
  const { t } = useI18n();
  const price = Number(params.price);
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = parseRwf(amount);

  const submit = async () => {
    if (value == null || value <= 0 || (Number.isFinite(price) && value > price)) {
      setError(t('offer.err.amount', { price: formatRwf(price) }));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const result = await offers.make(params.itemId, value);
      if (params.from === 'chat') router.back();
      else router.replace({ pathname: '/chat/[id]', params: { id: result.conversation_id } });
    } catch (e) {
      setSending(false);
      if (isApiError(e, 'validation_error')) {
        setError(t('offer.err.amount', { price: formatRwf(price) }));
      } else {
        setError(errorMessage(t, e));
      }
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {params.title ? <Label variant="subtitle">{params.title}</Label> : null}
      {Number.isFinite(price) ? (
        <Label variant="muted">{t('offer.asking', { price: formatRwf(price) })}</Label>
      ) : null}
      <Label variant="label">{t('offer.amount')}</Label>
      <Input
        value={amount}
        onChangeText={setAmount}
        placeholder={Number.isFinite(price) ? String(Math.round(price * 0.9)) : ''}
        keyboardType="number-pad"
        autoFocus
        accessibilityLabel={t('offer.amount')}
        onSubmitEditing={submit}
      />
      {value != null ? <Label variant="muted">{formatRwf(value)}</Label> : null}
      <Label variant="muted">{t('offer.hint')}</Label>
      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('offer.send')} onPress={submit} loading={sending} disabled={!amount.trim()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.sm },
});
