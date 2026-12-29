import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { AreaMap } from '@/components/area-map';
import { BookingStatusBadge, TableTypeRow } from '@/components/booking-bits';
import { EmptyView, ErrorView, IconButton, LoadingView, Notice } from '@/components/common';
import { EventStatusBadge, LiveBadge, ScheduleLines } from '@/components/event-bits';
import { ItemFeed } from '@/components/item-feed';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bookingErrorMessage, bookingsApi } from '@/lib/bookings';
import { notify } from '@/lib/dialog';
import { usePricing } from '@/lib/catalog';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { mapsUrl } from '@/lib/location';
import { useRealtimeEvent } from '@/lib/realtime';
import { useRequireLogin } from '@/lib/require-login';
import { EMPTY_FILTERS, eventItemsFilter } from '@/lib/search';
import type { SaleEvent, TableType } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * Public pop-up page (API-M4.md §3, `GET /v1/events/{id}`, login optional): venue with its public
 * address and pin, schedule, organizer, table types with availability and **Book**, the viewer's
 * booking, RSVP, and the items sellers bring (Meilisearch `items`, `event.id = "…"`).
 * Refreshes on `event.updated` and `booking.updated`.
 */
export default function PopUpScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [event, setEvent] = useState<SaleEvent | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const pricing = usePricing().data;
  const holdMinutes = pricing?.pop_up.booking_hold_minutes;
  // `event.starting` goes out this long before the start (`events.reminder_hours`, M6a.1).
  const reminderHours = pricing?.events.reminder_hours;

  const load = useCallback(async () => {
    try {
      const next = await eventsApi.get(id);
      if (next.type !== 'pop_up') {
        router.replace({ pathname: next.type === 'market' ? '/market/[id]' : '/yard-sale/[id]', params: { id } });
        return;
      }
      setEvent(next);
      setError(null);
    } catch (e) {
      if (isApiError(e) && e.status === 404) setEvent(null);
      else setError(eventErrorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (
      e.type === 'resync' ||
      (e.type === 'event.updated' && e.event_id === id) ||
      (e.type === 'booking.updated' && e.event_id === id)
    ) {
      load();
    }
  });

  const extraFilter = useMemo(() => eventItemsFilter(id), [id]);

  if (error && event === undefined) return <ErrorView message={error} onRetry={load} />;
  if (event === undefined) return <LoadingView />;
  if (event === null) {
    return (
      <EmptyView
        icon="eye-off-outline"
        title={t('popUp.unavailable')}
        body={t('yardSale.unavailableHint')}
        action={<Button variant="link" title={t('common.back')} onPress={() => router.back()} />}
      />
    );
  }

  const mine = !!user && event.host.id === user.id;
  const live = event.status === 'published';
  const venue = event.venue;
  const location = venue?.location ?? event.location ?? event.location_public;
  const address = venue?.address ?? event.address ?? '';
  const myBooking = event.my_booking;
  const canBook = live && event.bookings_open && !mine && !myBooking;

  const selectedTable = canBook ? (event.tables ?? []).find((x) => x.id === tableId && x.available > 0) : undefined;
  const approval = event.booking_mode === 'approval';

  const book = (table: TableType) =>
    requireLogin(async () => {
      setBusy(`book-${table.id}`);
      try {
        const result = await bookingsApi.book(event.id, table.id);
        if (result.payment) router.push({ pathname: '/payment/[id]', params: { id: result.payment.id } });
        else router.push({ pathname: '/bookings/[id]', params: { id: result.booking.id } });
      } catch (e) {
        notify(t('common.error'), bookingErrorMessage(t, e));
        load();
      } finally {
        setBusy(null);
      }
    });

  const rsvp = () =>
    requireLogin(async () => {
      setBusy('rsvp');
      try {
        setEvent(await eventsApi.rsvp(event.id));
      } catch (e) {
        notify(t('common.error'), eventErrorMessage(t, e));
        load();
      } finally {
        setBusy(null);
      }
    });

  const unrsvp = async () => {
    setBusy('rsvp');
    try {
      await eventsApi.unrsvp(event.id);
      await load();
    } catch (e) {
      notify(t('common.error'), eventErrorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  const openMaps = async () => {
    try {
      await Linking.openURL(mapsUrl(location, address));
    } catch {
      notify(t('yardSale.address'), address);
    }
  };

  const share = async () => {
    const url = Linking.createURL(`/pop-up/${event.id}`);
    if (Platform.OS === 'web' && !(globalThis.navigator && 'share' in globalThis.navigator)) {
      await Clipboard.setStringAsync(url);
      notify(t('item.linkCopied'));
      return;
    }
    try {
      await Share.share({ message: `${event.title}\n${url}`, url, title: event.title });
    } catch {
      // cancelled
    }
  };

  const report = () =>
    requireLogin(() => router.push({ pathname: '/report', params: { targetType: 'event', targetId: event.id } }));

  const header = (
    <View style={styles.header}>
      {event.cover_url ? (
        <Image source={{ uri: event.cover_url }} style={styles.cover} contentFit="cover" transition={150} />
      ) : null}
      <View style={styles.badges}>
        {event.status !== 'published' ? <EventStatusBadge status={event.status} /> : null}
        <LiveBadge openNow={false} sessionNow={event.session_now} />
      </View>
      <Label variant="title">{event.title}</Label>

      {event.status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('popUp.cancelledTitle')}</Label>
          {event.cancel_reason ? <Label>{event.cancel_reason}</Label> : null}
        </Notice>
      ) : null}
      {event.status === 'ended' ? (
        <Notice tone="info">
          <Label>{t('popUp.endedBody')}</Label>
        </Notice>
      ) : null}

      <ScheduleLines schedule={event.schedule} />

      {myBooking ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: myBooking.id } })}
          style={({ pressed }) => [styles.myBooking, pressed && styles.pressed]}>
          <Ionicons name="grid" size={22} color={colors.primaryStrong} />
          <View style={styles.fill}>
            <Label style={styles.bold}>{t('popUp.yourBooking')}</Label>
            <BookingStatusBadge status={myBooking.status} />
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
        </Pressable>
      ) : null}

      <Label variant="label">{t('popUp.venue')}</Label>
      <Notice tone="success">
        {venue?.photos[0] ? (
          <Image source={{ uri: venue.photos[0] }} style={styles.venuePhoto} contentFit="cover" />
        ) : null}
        <Label style={styles.bold}>{venue?.name ?? event.title}</Label>
        <Label>{address}</Label>
        <Label variant="muted" style={styles.small}>
          {event.sector}, {event.district}
        </Label>
        <Button variant="secondary" title={t('order.openMaps')} onPress={openMaps} />
      </Notice>
      <AreaMap lat={location.lat} lng={location.lng} radiusM={0} />

      <Label variant="label">{t('popUp.organizer')}</Label>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({ pathname: '/seller/[id]', params: { id: event.host.id, name: event.host.name ?? '' } })
        }
        style={({ pressed }) => [styles.host, pressed && styles.pressed]}>
        {event.host.avatar_url ? (
          <Image source={{ uri: event.host.avatar_url }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarEmpty]}>
            <Ionicons name="person" size={22} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <View style={styles.hostName}>
            <Label style={styles.bold}>{event.host.name || t('chat.someone')}</Label>
            {event.host.verified ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} /> : null}
          </View>
          <Label variant="muted">{t('yardSale.going', { count: event.rsvp_count })}</Label>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
      </Pressable>

      {event.description ? <Label style={styles.description}>{event.description}</Label> : null}

      <Label variant="subtitle">{t('popUp.tables')}</Label>
      {live ? (
        <Label variant="muted">
          {event.bookings_open
            ? event.bookings_close_at
              ? t('popUp.bookingsOpenUntil', { time: formatDateTime(event.bookings_close_at, locale) })
              : t('popUp.bookingsOpen')
            : t('popUp.bookingsClosed')}
          {event.bookings_open && event.booking_mode === 'approval' ? ` ${t('popUp.approvalMode')}` : ''}
        </Label>
      ) : null}
      {canBook ? <Label variant="label">{t('popUp.chooseTable')}</Label> : null}
      {(event.tables ?? []).map((table) => (
        <TableTypeRow
          key={table.id}
          table={table}
          canBook={canBook}
          selected={selectedTable?.id === table.id}
          onSelect={() => setTableId(table.id)}
        />
      ))}
      {canBook ? (
        <Notice tone={approval ? 'warning' : 'success'}>
          <View style={styles.noticeRow}>
            <Ionicons name={approval ? 'person-add-outline' : 'flash-outline'} size={18} color={approval ? colors.warning : colors.success} />
            <Label style={[styles.small, styles.bold, styles.flex1]}>
              {approval ? t('popUp.approvalNotice') : t('popUp.instantNotice')}
            </Label>
          </View>
          <Label variant="small">{t('popUp.bookHint')}</Label>
        </Notice>
      ) : null}

      {!mine ? <Button variant="link" title={t('popUp.report')} onPress={report} /> : null}

      <Label variant="subtitle">{t('popUp.itemsAt', { count: event.item_count })}</Label>
    </View>
  );

  return (
    <View style={styles.fill}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => <IconButton icon="share-outline" label={t('item.share')} onPress={share} />,
        }}
      />
      <ItemFeed
        filters={EMPTY_FILTERS}
        extraFilter={extraFilter}
        header={header}
        emptyTitle={t('yardSale.noItems')}
        emptyBody={t('popUp.noItemsHint')}
      />
      <View style={styles.footer}>
        {selectedTable ? (
          <>
            <Label variant="small">
              {selectedTable.deposit_rwf > 0
                ? t('popUp.feePlusDeposit', {
                    fee: formatRwf(selectedTable.price_rwf),
                    deposit: formatRwf(selectedTable.deposit_rwf),
                  })
                : t('popUp.fee', { amount: formatRwf(selectedTable.price_rwf) })}
            </Label>
            <View style={styles.totalRow}>
              <Label style={styles.bold}>{t('popUp.total')}</Label>
              <Label style={styles.total}>{formatRwf(selectedTable.price_rwf + selectedTable.deposit_rwf)}</Label>
            </View>
            <Button
              title={
                selectedTable.price_rwf + selectedTable.deposit_rwf === 0
                  ? t('popUp.book')
                  : approval
                    ? t('popUp.requestPay')
                    : holdMinutes
                      ? t('popUp.payHeld', { minutes: holdMinutes })
                      : t('popUp.bookConfirm.pay')
              }
              onPress={() => book(selectedTable)}
              loading={busy === `book-${selectedTable.id}`}
            />
          </>
        ) : mine ? (
          <Button
            title={t('popUp.manage')}
            onPress={() => router.push({ pathname: '/organizer/[id]', params: { id: event.id } })}
          />
        ) : event.rsvped ? (
          <>
            <View style={styles.going}>
              <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
              <Label style={styles.bold}>{t('popUp.interested')}</Label>
            </View>
            <Button variant="secondary" title={t('yardSale.unrsvp')} onPress={unrsvp} loading={busy === 'rsvp'} />
          </>
        ) : live ? (
          <>
            <Button title={t('yardSale.rsvp')} onPress={rsvp} loading={busy === 'rsvp'} />
            <Label variant="muted" style={styles.center}>
              {reminderHours != null
                ? t('popUp.rsvpHintHours', { when: t('time.hours', { count: reminderHours }) })
                : t('popUp.rsvpHint')}
            </Label>
          </>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  header: { gap: Spacing.sm, marginBottom: Spacing.sm },
  cover: { width: '100%', aspectRatio: 2, borderRadius: Radius.md, backgroundColor: c.muted },
  venuePhoto: { width: '100%', aspectRatio: 2.5, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  center: { textAlign: 'center', fontSize: 13 },
  description: { marginVertical: Spacing.sm, lineHeight: 22 },
  host: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
  },
  myBooking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: c.primarySoft,
  },
  hostName: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarEmpty: { backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  going: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex1: { flex: 1 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  total: { fontSize: 22, fontWeight: '800', color: c.primary },
  footer: {
    padding: Spacing.md,
    gap: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
}));
