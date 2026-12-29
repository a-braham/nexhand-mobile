import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { Notice } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { usePricing } from '@/lib/catalog';
import { offers } from '@/lib/chat';
import { errorMessage } from '@/lib/errors';
import { formatRwf, parseRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

const QUICK_PICKS = [5, 10, 15];

/**
 * Make an offer sheet (`Mobile · Chat · Make offer sheet`) and its counter-offer variant.
 *
 * - Opening offer: `POST /v1/items/{id}/offers`, at most the asking price; opens the chat.
 * - Counter (`?counterId=`): `POST /v1/offers/{id}/counter`, at most the asking price and not the open
 *   offer's amount (`?current=`). The answered offer becomes `countered`.
 * Offers stay open for `offers.ttl_hours` from /v1/pricing.
 */
export default function OfferScreen() {
  const styles = useStyles();
  const colors = useColors();
  const params = useLocalSearchParams<{
    itemId: string;
    price: string;
    title?: string;
    from?: string;
    name?: string;
    counterId?: string;
    current?: string;
  }>();
  const { t } = useI18n();
  const pricing = usePricing().data;
  const price = Number(params.price);
  const current = params.current ? Number(params.current) : null;
  const isCounter = !!params.counterId;
  const otherName = params.name || t('offer.theSeller');
  const hours = pricing?.offers?.ttl_hours ?? 48;
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = parseRwf(amount);
  const hasPrice = Number.isFinite(price) && price > 0;

  const picks = hasPrice
    ? QUICK_PICKS.map((percent) => ({ percent, amount: Math.round((price * (100 - percent)) / 100 / 50) * 50 })).filter(
        (p) => p.amount > 0 && p.amount !== current
      )
    : [];

  const submit = async () => {
    if (value == null || value <= 0 || (hasPrice && value > price)) {
      setError(t('offer.err.amount', { price: formatRwf(price) }));
      return;
    }
    if (isCounter && current != null && value === current) {
      setError(t('offer.err.sameAmount', { amount: formatRwf(current) }));
      return;
    }
    setSending(true);
    setError(null);
    try {
      if (isCounter) {
        await offers.counter(params.counterId!, value);
        router.back();
        return;
      }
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
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isCounter ? t('offer.titleCounter') : t('offer.title') }} />
      {hasPrice ? (
        <Label variant="muted">
          {params.title
            ? t('offer.itemAsking', { item: params.title, amount: formatRwf(price) })
            : t('offer.asking', { price: formatRwf(price) })}
        </Label>
      ) : null}
      <View style={[styles.amountBox, error ? styles.amountBoxError : null]}>
        <TextInput
          value={amount}
          onChangeText={(text) => {
            setAmount(text);
            setError(null);
          }}
          placeholder={hasPrice ? String(Math.round(price * 0.9)) : ''}
          placeholderTextColor={colors.inkMuted}
          keyboardType="number-pad"
          autoFocus
          accessibilityLabel={t('offer.amount')}
          onSubmitEditing={submit}
          style={styles.amountInput}
        />
        <Label style={styles.currency}>RWF</Label>
      </View>
      {value != null ? <Label variant="small">{formatRwf(value)}</Label> : null}
      {picks.length ? (
        <View style={styles.picks}>
          {picks.map((pick) => (
            <Pressable
              key={pick.percent}
              accessibilityRole="button"
              accessibilityLabel={t('offer.quickLabel', { amount: formatRwf(pick.amount), percent: pick.percent })}
              onPress={() => {
                setAmount(String(pick.amount));
                setError(null);
              }}
              style={({ pressed }) => [styles.pick, pressed && styles.pressed]}>
              <Label style={styles.pickText}>
                {t('offer.quick', { percent: pick.percent, amount: pick.amount.toLocaleString('en-US') })}
              </Label>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Notice tone="info">
        <Label variant="small">
          {isCounter && current != null
            ? t('offer.counterFor', { name: otherName, amount: formatRwf(current), hours })
            : t('offer.openFor', { name: otherName, hours })}
        </Label>
      </Notice>
      {error ? <Label variant="error">{error}</Label> : null}
      <Button
        title={isCounter ? t('offer.sendCounter') : t('offer.send')}
        onPress={submit}
        loading={sending}
        disabled={!amount.trim()}
      />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  content: { padding: Spacing.md, gap: Spacing.md },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 2,
    borderColor: c.primary,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    minHeight: 64,
    backgroundColor: c.surface,
  },
  amountBoxError: { borderColor: c.danger },
  amountInput: { flex: 1, fontSize: 30, fontWeight: '800', color: c.ink, paddingVertical: Spacing.sm },
  currency: { fontSize: 18, color: c.inkMuted },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  pick: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: c.surface,
  },
  pickText: { fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.6 },
}));
