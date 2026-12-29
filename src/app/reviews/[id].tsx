import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { EmptyView, ErrorView } from '@/components/common';
import { RatingStats, ReviewCard, useReportReview } from '@/components/review-bits';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { reviewsApi } from '@/lib/reviews';
import { makeStyles, useColors } from '@/lib/theme';
import type { Reputation, Review, ReviewSummary } from '@/lib/types';

const PAGE = 20;

/**
 * A seller's reviews (`Mobile · Seller · Reviews`, `GET /v1/users/{id}/reviews`, newest first, cursor). The stats row
 * reads the page's `summary` (count, average; null = "New seller"). The frame has no per-star bars, so `summary.stars`
 * isn't drawn.
 */
export default function SellerReviewsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t } = useI18n();
  const reportReview = useReportReview();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [reputation, setReputation] = useState<Reputation | null>(null);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const sellerName = name || t('chat.someone');

  const load = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await reviewsApi.forUser(id, { limit: PAGE });
      if (gen !== generation.current) return;
      setReviews(page.data);
      setReputation(page.reputation);
      setSummary(page.summary);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(errorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await reviewsApi.forUser(id, { cursor, limit: PAGE });
      setReviews((list) => [...(list ?? []), ...page.data.filter((r) => !list?.some((x) => x.id === r.id))]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  if (error && !reviews) return <ErrorView message={error} onRetry={load} />;

  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title: t('review.listTitle', { name: sellerName }) }} />
      <FlatList
        style={styles.fill}
        contentContainerStyle={styles.content}
        data={reviews ?? []}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={reputation ? <RatingStats reputation={reputation} summary={summary} /> : undefined}
        renderItem={({ item }) => (
          <ReviewCard review={item} sellerName={sellerName} showItem onReport={() => reportReview(item)} />
        )}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={
          reviews ? (
            <EmptyView icon="star-outline" title={t('review.none')} />
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.sm },
  loading: { marginTop: Spacing.xl },
}));
