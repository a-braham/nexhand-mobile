import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';

import { BookingRow } from '@/components/booking-bits';
import { Chip, ErrorView } from '@/components/common';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { bookingErrorMessage, bookingsApi } from '@/lib/bookings';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Booking } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Filter = 'current' | 'past';

/** Profile → My table bookings (`GET /v1/me/bookings?status=current|past`, cursor). */
export default function MyBookingsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [status, setStatus] = useState<Filter>('current');
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await bookingsApi.mine({ status, limit: 20 });
      if (gen !== generation.current) return;
      setBookings(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(bookingErrorMessage(t, e));
    }
  }, [status, t]);

  useFocusEffect(
    useCallback(() => {
      loadFirst();
    }, [loadFirst])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'booking.updated' || e.type === 'resync') loadFirst();
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await bookingsApi.mine({ status, cursor, limit: 20 });
      if (gen !== generation.current) return;
      setBookings((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <View style={styles.fill}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {(['current', 'past'] as Filter[]).map((s) => (
          <Chip
            key={s}
            label={s === 'current' ? t('myYardSales.current') : t('myYardSales.past')}
            selected={status === s}
            onPress={() => {
              if (s === status) return;
              setStatus(s);
              setBookings(null);
            }}
          />
        ))}
      </ScrollView>
      {error && !bookings ? (
        <ErrorView message={error} onRetry={loadFirst} />
      ) : (
        <FlatList
          data={bookings ?? []}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.list}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await loadFirst();
                setRefreshing(false);
              }}
            />
          }
          ListEmptyComponent={
            bookings ? (
              <EmptyState
                icon="grid-outline"
                title={status === 'current' ? t('bookings.empty') : t('myYardSales.emptyPast')}
                body={status === 'current' ? t('bookings.emptyHint') : undefined}
                action={
                  status === 'current' ? (
                    <Button
                      variant="link"
                      title={t('popUps.title')}
                      onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'pop_up' } })}
                    />
                  ) : undefined
                }
              />
            ) : (
              <ActivityIndicator color={colors.primary} style={styles.loading} />
            )
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
          renderItem={({ item }) => (
            <BookingRow
              booking={item}
              side="seller"
              onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: item.id } })}
            />
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
}));
