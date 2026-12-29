/**
 * Reviews (API-M6.md §2, DESIGN-BRIEF §2.2): stars, a review card, the star picker, and the review block on an
 * order (the buyer's review, or the prompt to leave one; the seller's one reply).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Notice } from '@/components/common';
import { Button, Card, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { usePricing } from '@/lib/catalog';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { useRequireLogin } from '@/lib/require-login';
import { reviewDaysLeft, reviewsApi } from '@/lib/reviews';
import { makeStyles, useColors } from '@/lib/theme';
import { formatRating } from '@/components/reputation';
import type { Order, Reputation, Review, ReviewSummary } from '@/lib/types';

/** Words for 1–5 stars ("Poor" … "Great"). */
export const STAR_WORDS: Record<number, MessageKey> = {
  1: 'review.star1',
  2: 'review.star2',
  3: 'review.star3',
  4: 'review.star4',
  5: 'review.star5',
};

/** Read-only stars. */
export function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      style={{ flexDirection: 'row', gap: 2 }}
      accessible
      accessibilityLabel={t('review.starsLabel', { n: rating })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= rating ? 'star' : 'star-outline'}
          size={size}
          color={n <= rating ? colors.accent : colors.inkMuted}
        />
      ))}
    </View>
  );
}

/** The 1–5 picker: five 48 pt buttons, announced as a single adjustable control. */
export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      style={styles.starInput}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('review.ratingLabel')}
      accessibilityValue={{ min: 0, max: 5, now: value, text: value ? t(STAR_WORDS[value]) : undefined }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment') onChange(Math.min(5, value + 1));
        if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(1, value - 1));
      }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} style={styles.starButton} hitSlop={2}>
          <Ionicons
            name={n <= value ? 'star' : 'star-outline'}
            size={40}
            color={n <= value ? colors.accent : colors.border}
          />
        </Pressable>
      ))}
    </View>
  );
}

/** One review: buyer, stars, date, text, the seller's reply, and an optional Report link. */
export function ReviewCard({
  review,
  sellerName,
  showItem = false,
  onReport,
}: {
  review: Review;
  sellerName: string;
  showItem?: boolean;
  onReport?: () => void;
}) {
  const styles = useStyles();
  const { t, locale } = useI18n();
  return (
    <Card>
      <View style={styles.head}>
        <View style={styles.headMain}>
          <Label style={styles.name} numberOfLines={1}>
            {review.buyer.name || t('chat.someone')}
          </Label>
          <Stars rating={review.rating} />
        </View>
        {onReport ? (
          <Pressable accessibilityRole="button" onPress={onReport} hitSlop={12} style={styles.report}>
            <Label variant="small" style={styles.reportText}>
              {t('seller.report')}
            </Label>
          </Pressable>
        ) : null}
      </View>
      <Label variant="small">
        {showItem && review.item_title ? `${review.item_title} · ` : ''}
        {formatDate(review.created_at, locale)}
      </Label>
      {review.hidden ? (
        <Notice tone="warning">
          <Label variant="small">{t('review.hiddenNote')}</Label>
        </Notice>
      ) : null}
      {review.body ? <Label>{review.body}</Label> : null}
      {review.reply ? (
        <View style={styles.reply}>
          <Label style={styles.replyTitle}>{t('review.replyFrom', { name: sellerName })}</Label>
          <Label variant="muted">{review.reply}</Label>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * The review block on an order. Buyer: their review, or "How was {seller}?" with the days left (when
 * `actions.review`), or "the time has ended". Seller: the buyer's review and, once, a reply box.
 */
export function OrderReviewSection({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const styles = useStyles();
  const { t } = useI18n();
  const pricing = usePricing().data;
  const config = pricing?.reviews;
  const role = order.my_role;
  const review = order.review ?? null;
  const sellerName = order.seller.name || t('chat.someone');

  if (role === 'buyer') {
    if (review) {
      return (
        <View style={styles.section}>
          <Label variant="label">{t('review.yours')}</Label>
          <ReviewCard review={review} sellerName={sellerName} />
        </View>
      );
    }
    const daysLeft = config ? reviewDaysLeft(order.completed_at, config.window_days) : null;
    if (order.actions.review) {
      return (
        <Card style={styles.prompt}>
          <Label variant="subtitle">{t('review.howWas', { name: sellerName })}</Label>
          {config ? (
            <Label variant="muted">
              {t('review.windowHint', { days: config.window_days, count: daysLeft ?? config.window_days })}
            </Label>
          ) : null}
          <Button
            icon="star-outline"
            title={t('review.leave')}
            onPress={() => router.push({ pathname: '/review/[id]', params: { id: order.id } })}
          />
        </Card>
      );
    }
    if (order.status === 'completed' && daysLeft === 0) {
      return (
        <Notice tone="info">
          <Label variant="small">{t('review.closed')}</Label>
        </Notice>
      );
    }
    return null;
  }

  if (role === 'seller' && review) {
    return (
      <View style={styles.section}>
        <Label variant="label">{t('review.buyersReview')}</Label>
        <ReviewCard review={review} sellerName={sellerName} />
        {!review.reply ? (
          <ReplyBox review={review} maxChars={config?.max_chars ?? null} onDone={onChanged} />
        ) : null}
      </View>
    );
  }
  return null;
}

function ReplyBox({
  review,
  maxChars,
  onDone,
}: {
  review: Review;
  maxChars: number | null;
  onDone: () => void;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = text.trim();
  const tooLong = maxChars != null && trimmed.length > maxChars;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await reviewsApi.reply(review.id, trimmed);
      setText('');
      onDone();
    } catch (e) {
      if (isApiError(e, 'already_replied')) onDone();
      else setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Label style={styles.name}>{t('review.reply')}</Label>
      <Label variant="small">{t('review.replyOnce')}</Label>
      <Input
        value={text}
        onChangeText={setText}
        multiline
        placeholder={t('review.replyPlaceholder')}
        style={styles.replyInput}
        accessibilityLabel={t('review.reply')}
      />
      {maxChars != null ? (
        <Label variant="small" style={[styles.counter, tooLong && styles.over]}>
          {t('review.counter', { count: trimmed.length, max: maxChars })}
        </Label>
      ) : null}
      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('review.sendReply')} onPress={send} loading={busy} disabled={!trimmed || tooLong} />
    </Card>
  );
}

/**
 * Stat cards: Rating (average, or "New" before `reviews.min_to_show`), Reviews, Sales, Disputes lost, and
 * Followers for sellers with a public storefront. Wraps on narrow phones and with large text.
 */
export function RatingStats({ reputation, summary }: { reputation: Reputation; summary?: ReviewSummary | null }) {
  const styles = useStyles();
  const { t, locale } = useI18n();
  // The reviews page's `summary` (M6a.1) when there is one; a null average means "New seller".
  const average = summary ? summary.average : reputation.new_seller ? null : reputation.rating_average;
  const count = summary ? summary.count : reputation.reviews_count;
  const stats: { value: string; label: string }[] = [
    {
      value: average != null ? `${formatRating(average, locale)} ★` : t('review.statNew'),
      label: t('review.statRating'),
    },
    { value: String(count), label: t('review.statReviews') },
    { value: String(reputation.completed_sales), label: t('review.statSales') },
    { value: String(reputation.disputes_lost), label: t('review.statDisputesLost') },
  ];
  if (reputation.followers != null) {
    stats.push({ value: String(reputation.followers), label: t('review.statFollowers') });
  }
  return (
    <Card style={styles.stats}>
      {stats.map((s) => (
        <View key={s.label} style={styles.stat} accessible accessibilityLabel={`${s.value} ${s.label}`}>
          <Label style={styles.statValue}>{s.value}</Label>
          <Label variant="small" style={styles.statLabel}>
            {s.label}
          </Label>
        </View>
      ))}
    </Card>
  );
}

/** Opens the report sheet for a review (asks guests to log in first). */
export function useReportReview() {
  const requireLogin = useRequireLogin();
  return (review: Review) =>
    requireLogin(() => router.push({ pathname: '/report', params: { targetType: 'review', targetId: review.id } }));
}

const useStyles = makeStyles((c) => ({
  section: { gap: Spacing.sm },
  prompt: { gap: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  headMain: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  name: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  report: { minHeight: 44, justifyContent: 'center' },
  reportText: { fontWeight: '600' },
  reply: { backgroundColor: c.muted, borderRadius: Radius.md, padding: Spacing.sm + 4, gap: 2 },
  replyTitle: { fontSize: 14, fontWeight: '700' },
  replyInput: { minHeight: 88, textAlignVertical: 'top', paddingTop: Spacing.sm + 4 },
  counter: { textAlign: 'right' },
  over: { color: c.danger },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', rowGap: Spacing.sm },
  stat: { minWidth: 72, flexGrow: 1, flexBasis: '20%', alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { textAlign: 'center' },
  starInput: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.xs },
  starButton: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
}));
