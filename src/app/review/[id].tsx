import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorView, LoadingView, Notice } from '@/components/common';
import { STAR_WORDS, StarInput } from '@/components/review-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { usePricing } from '@/lib/catalog';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { ordersApi } from '@/lib/orders';
import { reviewDaysLeft, reviewsApi } from '@/lib/reviews';
import { makeStyles, useColors } from '@/lib/theme';
import type { Order } from '@/lib/types';

/**
 * Leave a review (`Mobile · Review · Leave a review`): 1–5 stars and optional text, once per completed order,
 * within `reviews.window_days`; the text limit is `reviews.max_chars` (both from `/v1/pricing`).
 */
export default function LeaveReviewScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const config = usePricing().data?.reviews;
  const [order, setOrder] = useState<Order | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await ordersApi.get(id));
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (loadError && !order) return <ErrorView message={loadError} onRetry={load} />;
  if (!order) return <LoadingView />;

  const sellerName = order.seller.name || t('chat.someone');
  const item = order.items[0];
  const daysLeft = config ? reviewDaysLeft(order.completed_at, config.window_days) : null;
  const maxChars = config?.max_chars ?? null;
  const text = body.trim();
  const tooLong = maxChars != null && text.length > maxChars;
  const closed = !order.actions.review && !order.review;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await reviewsApi.create(order.id, { rating, body: text || undefined });
      notify(t('review.thanks'), '');
      router.back();
    } catch (e) {
      if (isApiError(e, 'already_reviewed')) {
        router.back();
        return;
      }
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.fill} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: t('review.howWas', { name: sellerName }) }} />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Label variant="muted">
            {item?.title ?? ''}
            {daysLeft != null ? ` · ${t('review.daysLeft', { count: daysLeft })}` : ''}
          </Label>
          {item?.photo_url ? (
            <Image source={{ uri: item.photo_url }} style={styles.photo} contentFit="cover" />
          ) : (
            <View style={[styles.photo, styles.photoEmpty]}>
              <Ionicons name="image-outline" size={32} color={colors.inkMuted} />
            </View>
          )}
          {closed ? (
            <Notice tone="info">
              <Label>{t('review.closed')}</Label>
            </Notice>
          ) : (
            <>
              <StarInput value={rating} onChange={setRating} />
              <Label style={styles.ratingText}>
                {rating ? t('review.ratingWord', { word: t(STAR_WORDS[rating]), n: rating }) : t('review.pickStars')}
              </Label>
              <Input
                value={body}
                onChangeText={setBody}
                multiline
                placeholder={t('review.placeholder')}
                accessibilityLabel={t('review.placeholder')}
                style={styles.input}
              />
              {maxChars != null ? (
                <Label variant="small" style={[styles.counter, tooLong && styles.over]}>
                  {t('review.counter', { count: text.length, max: maxChars })}
                </Label>
              ) : null}
              {config ? (
                <Label variant="small" style={styles.center}>
                  {t('review.oncePerOrder', { days: config.window_days })}
                </Label>
              ) : null}
              {error ? <Label variant="error">{error}</Label> : null}
            </>
          )}
        </ScrollView>
        {closed ? null : (
          <View style={styles.footer}>
            <Button title={t('review.post')} onPress={submit} loading={busy} disabled={!rating || tooLong} />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md },
  photo: { width: '100%', aspectRatio: 2.8, borderRadius: Radius.lg, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  ratingText: { textAlign: 'center', fontWeight: '700', color: c.inkMuted },
  input: { minHeight: 140, textAlignVertical: 'top', paddingTop: Spacing.sm + 4 },
  counter: { textAlign: 'center' },
  over: { color: c.danger },
  center: { textAlign: 'center' },
  footer: {
    padding: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
}));
