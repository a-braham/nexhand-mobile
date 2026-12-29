import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';

import { BookingRow } from '@/components/booking-bits';
import { Chip, EmptyView, ErrorView, LoadingView, Notice } from '@/components/common';
import { EventStatusBadge, ScheduleLines } from '@/components/event-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { bookingErrorMessage, bookingsApi, openOrganizerConsole } from '@/lib/bookings';
import { usePricing } from '@/lib/catalog';
import { notify } from '@/lib/dialog';
import { eventsApi } from '@/lib/events';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useNow } from '@/lib/clock';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Booking, BookingStatus, SaleEvent } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Booking filters on the organizer view (null = all). */
const FILTERS: (BookingStatus | null)[] = [null, 'pending_approval', 'confirmed', 'checked_in', 'no_show', 'cancelled'];

/**
 * Organizer view of one pop-up (API-M4.md): status, the organizer summary (bookings, tables, fees,
 * commission, payout, deposits), Check in sellers, and the bookings (`GET /v1/events/{id}/bookings`)
 * with Approve on requests. Editing the pop-up, its venue and tables stays on the web console.
 */
export default function OrganizerPopUpScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const [event, setEvent] = useState<SaleEvent | null>(null);
  const [filter, setFilter] = useState<BookingStatus | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [approving, setApproving] = useState<string | null>(null);
  const generation = useRef(0);
  // Re-render now and then so time-based buttons (cancel, contest, check-in) follow the clock.
  const now = useNow(true, 30_000);
  // Check-in opens this long before the start (`events.check_in_opens_hours`, M6a.1).
  const checkInHours = usePricing().data?.events.check_in_opens_hours;

  const load = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const [next, page] = await Promise.all([eventsApi.get(id), bookingsApi.forEvent(id, { status: filter, limit: 30 })]);
      if (gen !== generation.current) return;
      // Payouts and settlement notices don't say the type: markets have their own organizer view.
      if (next.type === 'market') {
        router.replace({ pathname: '/organizer/market/[id]', params: { id } });
        return;
      }
      setEvent(next);
      setBookings(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(bookingErrorMessage(t, e));
    }
  }, [id, filter, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (
      e.type === 'resync' ||
      (e.type === 'event.updated' && e.event_id === id) ||
      (e.type === 'booking.updated' && (e.event_id === id || !e.event_id))
    ) {
      load();
    }
  });

  if (!event) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await bookingsApi.forEvent(id, { status: filter, cursor, limit: 30 });
      if (gen !== generation.current) return;
      setBookings((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const approve = async (booking: Booking) => {
    setApproving(booking.id);
    try {
      const next = await bookingsApi.approve(booking.id);
      setBookings((list) => (list ?? []).map((b) => (b.id === next.id ? next : b)));
    } catch (e) {
      notify(t('common.error'), bookingErrorMessage(t, e));
      load();
    } finally {
      setApproving(null);
    }
  };

  const summary = event.organizer_summary;
  const checkInWindow =
    event.status === 'published' &&
    checkInHours != null &&
    now >= new Date(event.starts_at).getTime() - checkInHours * 3_600_000 &&
    now < new Date(event.ends_at).getTime();

  const header = (
    <View style={styles.header}>
      <View style={styles.badges}>
        <EventStatusBadge status={event.status} />
      </View>
      <Label variant="title">{event.title}</Label>
      {event.venue ? (
        <Label variant="muted">
          {event.venue.name} · {event.venue.address}
        </Label>
      ) : null}
      <ScheduleLines schedule={event.schedule} />

      {event.status === 'draft' || event.status === 'in_review' ? (
        <Notice tone="info">
          <Label>{event.status === 'draft' ? t('organizer.draftHint') : t('organizer.inReviewHint')}</Label>
        </Notice>
      ) : null}
      {event.status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('popUp.cancelledTitle')}</Label>
          {event.cancel_reason ? <Label>{event.cancel_reason}</Label> : null}
          <Label>{t('organizer.cancelledRefunds')}</Label>
        </Notice>
      ) : null}
      {event.status === 'removed' ? (
        <Notice tone="danger">
          <Label>{t('yardSale.host.removed', { reason: event.removed_reason ?? '' })}</Label>
        </Notice>
      ) : null}

      {event.status === 'published' ? (
        <>
          <Button
            title={t('organizer.checkIn')}
            onPress={() => router.push({ pathname: '/organizer/check-in', params: { eventId: event.id, title: event.title } })}
          />
          {checkInHours != null && !checkInWindow ? (
            <Label variant="muted" style={styles.small}>
              {t('organizer.checkInWindow', { count: checkInHours })}
            </Label>
          ) : null}
        </>
      ) : null}

      {summary ? (
        <View style={styles.box}>
          <Label variant="label">{t('organizer.summary')}</Label>
          <Line label={t('organizer.tablesBooked')} value={`${summary.tables_booked} / ${summary.tables_total}`} />
          <Line label={t('bookingStatus.pending_approval')} value={String(summary.bookings.pending_approval)} />
          <Line label={t('bookingStatus.confirmed')} value={String(summary.bookings.confirmed)} />
          <Line label={t('bookingStatus.checked_in')} value={String(summary.bookings.checked_in)} />
          {summary.bookings.no_show ? (
            <Line label={t('bookingStatus.no_show')} value={String(summary.bookings.no_show)} />
          ) : null}
          <Line label={t('organizer.fees')} value={formatRwf(summary.fees_rwf)} />
          <Line label={t('organizer.commission')} value={`− ${formatRwf(summary.commission_rwf)}`} />
          <Line label={t('organizer.payout')} value={formatRwf(summary.payout_rwf)} bold />
          <Line label={t('organizer.depositsHeld')} value={formatRwf(summary.deposits_held_rwf)} />
          <Label variant="muted" style={styles.small}>
            {summary.settled_at
              ? t('organizer.settledAt', { time: formatDateTime(summary.settled_at, locale) })
              : t('organizer.settleHint')}
          </Label>
        </View>
      ) : null}

      <View style={styles.row}>
        <View style={styles.fill}>
          <Button
            variant="secondary"
            title={t('yardSale.host.viewPublic')}
            onPress={() => router.push({ pathname: '/pop-up/[id]', params: { id: event.id } })}
          />
        </View>
        <View style={styles.fill}>
          <Button variant="secondary" title={t('organizer.editOnWeb')} onPress={() => openOrganizerConsole()} />
        </View>
      </View>

      <Label variant="subtitle">{t('organizer.bookings')}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {FILTERS.map((f) => (
          <Chip
            key={f ?? 'all'}
            label={f ? t(`bookingStatus.${f}`) : t('category.all')}
            selected={filter === f}
            onPress={() => {
              if (f === filter) return;
              setFilter(f);
              setBookings(null);
            }}
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      data={bookings ?? []}
      keyExtractor={(b) => b.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={header}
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
        bookings ? (
          <EmptyView icon="grid-outline" title={t('organizer.noBookings')} />
        ) : (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
      renderItem={({ item }) => (
        <BookingRow
          booking={item}
          side="organizer"
          onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: item.id } })}
          onApprove={() => approve(item)}
          approving={approving === item.id}
        />
      )}
    />
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Label style={[styles.fill, bold && styles.bold]}>{label}</Label>
      <Label style={bold ? styles.bold : undefined}>{value}</Label>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  fill: { flex: 1 },
  list: { padding: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  header: { gap: Spacing.sm, marginBottom: Spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  chips: { gap: Spacing.sm, paddingVertical: Spacing.xs },
  box: { gap: Spacing.xs, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: c.muted },
  line: { flexDirection: 'row', alignItems: 'center' },
  loading: { marginVertical: Spacing.lg },
}));
