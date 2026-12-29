import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { BookingStatusBadge, CheckInPass } from '@/components/booking-bits';
import { ErrorView, ItemStatusBadge, LoadingView, Notice } from '@/components/common';
import { ScheduleLines } from '@/components/event-bits';
import { Countdown } from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { bookingErrorMessage, bookingsApi } from '@/lib/bookings';
import { confirm } from '@/lib/dialog';
import { eventsApi } from '@/lib/events';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useNow } from '@/lib/clock';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Booking, BookingStatus, Item } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const CANCELLABLE: BookingStatus[] = ['pending_payment', 'pending_approval', 'confirmed'];
const CONTEST_MIN = 10;
const CONTEST_MAX = 2000;

/**
 * One table booking (API-M4.md §4), for the seller who booked it or the pop-up's organizer.
 * Seller: status and what it means, hold countdown + Pay, fee and deposit with their states, the
 * refund rules, the check-in QR and code, items at the table (attach / detach), cancel, contest a
 * no-show. Organizer: approve / reject a request, cancel (full refund). `booking.updated` refreshes.
 */
export default function BookingScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const me = useUser();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reason, setReason] = useState('');
  const [contestText, setContestText] = useState('');
  const [form, setForm] = useState<'cancel' | 'reject' | 'contest' | null>(null);
  // Re-render now and then so time-based buttons (cancel, contest, check-in) follow the clock.
  const now = useNow(true, 30_000);

  const load = useCallback(async () => {
    try {
      const next = await bookingsApi.get(id);
      setBooking(next);
      setError(null);
      const seller = next.seller.id === me.id;
      if (seller && (next.status === 'confirmed' || next.status === 'checked_in')) {
        // The seller's items at this pop-up (one live booking per seller per pop-up).
        setItems((await eventsApi.items(next.event.id)).data);
      } else {
        setItems([]);
      }
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    }
  }, [id, me.id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if ((e.type === 'booking.updated' && e.booking_id === id) || e.type === 'resync') load();
  });

  if (!booking) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const isSeller = booking.seller.id === me.id;
  const isOrganizer = booking.event.organizer.id === me.id;
  const status = booking.status;
  const started = now >= new Date(booking.event.starts_at).getTime();
  const canCancel = (isSeller || isOrganizer) && CANCELLABLE.includes(status) && !started;
  const feeBack = now < new Date(booking.fee_refundable_until).getTime();
  const contestOpen =
    isSeller &&
    status === 'no_show' &&
    !booking.contest &&
    !!booking.contest_until &&
    now < new Date(booking.contest_until).getTime();

  const run = async (name: string, task: () => Promise<void>) => {
    setBusy(name);
    setActionError(null);
    try {
      await task();
    } catch (e) {
      setActionError(bookingErrorMessage(t, e));
      if (isApiError(e) && e.status === 409) load();
    } finally {
      setBusy(null);
    }
  };

  /** What cancelling does now, in words (API-M4.md §4 "Seller cancels"). */
  const cancelConsequence = () => {
    if (isOrganizer) return t('booking.cancel.organizer');
    if (status === 'pending_payment') return t('booking.cancel.unpaid');
    if (status === 'pending_approval') return t('booking.cancel.full');
    return feeBack ? t('booking.cancel.full') : t('booking.cancel.depositOnly');
  };

  const cancel = () =>
    run('cancel', async () => {
      const ok = await confirm(t('booking.cancel.title'), cancelConsequence(), {
        ok: t('booking.cancel.ok'),
        cancel: t('common.back'),
        destructive: true,
      });
      if (!ok) return;
      setBooking(await bookingsApi.cancel(booking.id, reason.trim() || undefined));
      setForm(null);
      setReason('');
    });

  /** The open payment, or a new one if the last failed while the hold lasts (`POST /v1/bookings/{id}/pay`). */
  const pay = () =>
    run('pay', async () => {
      const payment = await bookingsApi.pay(booking.id);
      router.push({ pathname: '/payment/[id]', params: { id: payment.id } });
    });

  const approve = () => run('approve', async () => setBooking(await bookingsApi.approve(booking.id)));

  const reject = () =>
    run('reject', async () => {
      const text = reason.trim();
      if (!text) throw new Error(t('organizer.rejectReasonRequired'));
      setBooking(await bookingsApi.reject(booking.id, text));
      setForm(null);
      setReason('');
    });

  const contest = () =>
    run('contest', async () => {
      const text = contestText.trim();
      if (text.length < CONTEST_MIN || text.length > CONTEST_MAX) {
        throw new Error(t('booking.contest.length', { min: CONTEST_MIN, max: CONTEST_MAX }));
      }
      setBooking(await bookingsApi.contest(booking.id, text));
      setForm(null);
    });

  const detach = (item: Item) =>
    run(`detach-${item.id}`, async () => {
      const covered = item.covered_by === 'table_booking';
      const ok = await confirm(
        t('booking.items.detachTitle'),
        covered ? t('booking.items.detachCoveredBody') : t('yardSale.host.detachBody'),
        { ok: t('yardSale.host.detach'), cancel: t('common.cancel'), destructive: covered }
      );
      if (!ok) return;
      setBooking(await bookingsApi.detach(booking.id, item.id));
      setItems((list) => list.filter((i) => i.id !== item.id));
    });

  const openEvent = () => router.push({ pathname: '/pop-up/[id]', params: { id: booking.event.id } });

  const explainKey = isSeller ? (`booking.explain.${status}` as const) : (`booking.explainOrg.${status}` as const);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      <Pressable
        accessibilityRole="link"
        onPress={openEvent}
        style={({ pressed }) => [styles.event, pressed && styles.pressed]}>
        {booking.event.venue?.photos[0] ? (
          <Image source={{ uri: booking.event.venue.photos[0] }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.empty]}>
            <Ionicons name="grid-outline" size={22} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <Label style={styles.bold} numberOfLines={2}>
            {booking.event.title}
          </Label>
          {booking.event.venue ? (
            <Label variant="muted" numberOfLines={2}>
              {booking.event.venue.name} · {booking.event.venue.address}
            </Label>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
      </Pressable>
      <ScheduleLines schedule={booking.event.schedule} muted />

      <View style={styles.statusRow}>
        <Label variant="subtitle" style={styles.fill}>
          {booking.table_type.name}
        </Label>
        <BookingStatusBadge status={status} />
      </View>
      <Label>{t(explainKey)}</Label>

      {isOrganizer && !isSeller ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: '/seller/[id]', params: { id: booking.seller.id, name: booking.seller.name ?? '' } })
          }
          style={({ pressed }) => [styles.event, pressed && styles.pressed]}>
          {booking.seller.avatar_url ? (
            <Image source={{ uri: booking.seller.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.empty]}>
              <Ionicons name="person" size={20} color={colors.inkMuted} />
            </View>
          )}
          <View style={styles.fill}>
            <Label variant="label">{t('organizer.seller')}</Label>
            <Label style={styles.bold}>{booking.seller.name || t('chat.someone')}</Label>
            <Label variant="muted" style={styles.small}>
              {t('booking.itemCount', { count: booking.item_count })}
            </Label>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
        </Pressable>
      ) : null}

      {/* Waiting for payment: the hold and the payment screen. */}
      {isSeller && status === 'pending_payment' ? (
        <Notice tone="warning">
          <Countdown until={booking.hold_expires_at} label={t('booking.holdLeft')} expired={t('booking.holdOver')} />
          <Label>{t('booking.holdHint')}</Label>
          <Button
            title={t('booking.pay', { amount: formatRwf(booking.total_rwf) })}
            onPress={pay}
            loading={busy === 'pay'}
          />
        </Notice>
      ) : null}

      {/* The check-in pass. */}
      {isSeller && status === 'confirmed' && booking.check_in_qr && booking.check_in_code ? (
        <CheckInPass
          qr={booking.check_in_qr}
          code={booking.check_in_code}
          status={`${t('bookingStatus.confirmed')} · ${booking.table_type.name}`}
        />
      ) : null}
      {status === 'checked_in' && booking.checked_in_at ? (
        <Notice tone="success">
          <Label style={styles.bold}>
            {t('booking.checkedInAt', { time: formatDateTime(booking.checked_in_at, locale) })}
          </Label>
          {booking.deposit_rwf > 0 ? <Label>{t('booking.depositBack')}</Label> : null}
        </Notice>
      ) : null}

      {/* Money. */}
      <View style={styles.box}>
        <View style={styles.line}>
          <Label style={styles.fill}>{t('booking.fee')}</Label>
          <Label>{formatRwf(booking.fee_rwf)}</Label>
        </View>
        {booking.fee_rwf > 0 ? (
          <Label variant="muted" style={styles.small}>
            {t(`booking.feeState.${booking.fee_state}`)}
          </Label>
        ) : null}
        <View style={styles.line}>
          <Label style={styles.fill}>{t('booking.deposit')}</Label>
          <Label>{formatRwf(booking.deposit_rwf)}</Label>
        </View>
        {booking.deposit_rwf > 0 ? (
          <Label variant="muted" style={styles.small}>
            {t(`booking.depositState.${booking.deposit_state}`)}
          </Label>
        ) : null}
        <View style={[styles.line, styles.total]}>
          <Label style={[styles.fill, styles.bold]}>{t('booking.total')}</Label>
          <Label style={styles.bold}>{formatRwf(booking.total_rwf)}</Label>
        </View>
      </View>

      {/* Refund rules while the booking can still be cancelled. */}
      {isSeller && CANCELLABLE.includes(status) && status !== 'pending_payment' ? (
        <Notice tone="info">
          <Label variant="label">{t('booking.refunds.title')}</Label>
          {status === 'pending_approval' ? (
            <Label>{t('booking.refunds.pendingApproval')}</Label>
          ) : feeBack ? (
            <Label>
              {t('booking.refunds.before', { time: formatDateTime(booking.fee_refundable_until, locale) })}
            </Label>
          ) : (
            <Label>{t('booking.refunds.after')}</Label>
          )}
          <Label>{t('booking.refunds.deposit')}</Label>
          {booking.deposit_rwf > 0 ? <Label>{t('booking.refunds.noShow')}</Label> : null}
        </Notice>
      ) : null}

      {status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>
            {booking.cancelled_by ? t(`booking.cancelledBy.${booking.cancelled_by}`) : t('bookingStatus.cancelled')}
          </Label>
          {booking.cancel_reason ? <Label>{booking.cancel_reason === 'payment_timeout' ? t('booking.holdOver') : booking.cancel_reason}</Label> : null}
          <Label>{t('booking.refundsGoOut')}</Label>
        </Notice>
      ) : null}
      {status === 'rejected' ? (
        <Notice tone="danger">
          <Label style={styles.bold}>{t('booking.rejectedTitle')}</Label>
          {booking.rejected_reason ? <Label>{booking.rejected_reason}</Label> : null}
          <Label>{t('booking.refundsGoOut')}</Label>
        </Notice>
      ) : null}

      {/* No-show and its contest. */}
      {status === 'no_show' && booking.contest_until && !booking.contest ? (
        <Notice tone="danger">
          <Label>
            {contestOpen
              ? t('booking.contest.until', { time: formatDateTime(booking.contest_until, locale) })
              : t('booking.contest.closed')}
          </Label>
        </Notice>
      ) : null}
      {booking.contest ? (
        <Notice tone={booking.contest.decision ? 'info' : 'warning'}>
          <Label variant="label">{t('booking.contest.title')}</Label>
          <Label>{booking.contest.details}</Label>
          <Label variant="muted" style={styles.small}>
            {formatDateTime(booking.contest.at, locale)}
          </Label>
          <Label style={styles.bold}>
            {booking.contest.decision
              ? t(`booking.contest.decision.${booking.contest.decision}`)
              : t('booking.contest.waiting')}
          </Label>
          {booking.contest.note ? <Label>{booking.contest.note}</Label> : null}
        </Notice>
      ) : null}
      {contestOpen ? (
        form === 'contest' ? (
          <View style={styles.section}>
            <Label variant="label">{t('booking.contest.details')}</Label>
            <Input
              value={contestText}
              onChangeText={setContestText}
              multiline
              maxLength={CONTEST_MAX}
              placeholder={t('booking.contest.placeholder')}
              style={styles.multiline}
            />
            <Button title={t('booking.contest.submit')} onPress={contest} loading={busy === 'contest'} />
            <Button variant="link" title={t('common.cancel')} onPress={() => setForm(null)} />
          </View>
        ) : (
          <Button title={t('booking.contest.open')} onPress={() => setForm('contest')} />
        )
      ) : null}

      {/* Items at the table. */}
      {isSeller && (status === 'confirmed' || status === 'checked_in') ? (
        <View style={styles.section}>
          <Label variant="subtitle">{t('booking.items.title', { count: items.length })}</Label>
          <Label variant="muted">{t('booking.items.hint')}</Label>
          {items.length === 0 ? <Label variant="muted">{t('yardSale.host.noItems')}</Label> : null}
          {items.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              {item.photos[0] ? (
                <Image source={{ uri: item.photos[0].url }} style={styles.itemThumb} contentFit="cover" />
              ) : (
                <View style={styles.itemThumb} />
              )}
              <Pressable
                style={styles.fill}
                onPress={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })}>
                <Label numberOfLines={1}>{item.title}</Label>
                <Label variant="muted" style={styles.small}>
                  {formatRwf(item.price_rwf)}
                </Label>
                <ItemStatusBadge status={item.status} />
              </Pressable>
              {status === 'confirmed' ? (
                <Button
                  variant="link"
                  title={t('yardSale.host.detach')}
                  onPress={() => detach(item)}
                  loading={busy === `detach-${item.id}`}
                />
              ) : null}
            </View>
          ))}
          {status === 'confirmed' ? (
            <Button
              variant="secondary"
              title={t('yardSale.host.addItems')}
              onPress={() =>
                router.push({ pathname: '/my-yard-sales/attach', params: { bookingId: booking.id, eventId: booking.event.id } })
              }
            />
          ) : null}
        </View>
      ) : null}

      {actionError ? <Label variant="error">{actionError}</Label> : null}

      {/* Organizer: approve or reject a request. */}
      {isOrganizer && status === 'pending_approval' ? (
        <View style={styles.section}>
          <Button title={t('organizer.approve')} onPress={approve} loading={busy === 'approve'} />
          {form === 'reject' ? (
            <>
              <Label variant="label">{t('organizer.rejectReason')}</Label>
              <Input value={reason} onChangeText={setReason} maxLength={500} placeholder={t('organizer.rejectReason')} />
              <Button variant="danger" title={t('organizer.reject')} onPress={reject} loading={busy === 'reject'} />
              <Button variant="link" title={t('common.cancel')} onPress={() => setForm(null)} />
            </>
          ) : (
            <Button variant="secondary" title={t('organizer.reject')} onPress={() => setForm('reject')} />
          )}
          <Label variant="muted" style={styles.small}>
            {t('organizer.rejectHint')}
          </Label>
        </View>
      ) : null}

      {canCancel ? (
        form === 'cancel' ? (
          <View style={styles.section}>
            <Label variant="label">{t('booking.cancel.reason')}</Label>
            <Input value={reason} onChangeText={setReason} maxLength={500} placeholder={t('common.optional')} />
            <Label variant="muted">{cancelConsequence()}</Label>
            <Button variant="danger" title={t('booking.cancel.ok')} onPress={cancel} loading={busy === 'cancel'} />
            <Button variant="link" title={t('common.back')} onPress={() => setForm(null)} />
          </View>
        ) : (
          <Button variant="link" title={t('booking.cancel.button')} onPress={() => setForm('cancel')} />
        )
      ) : null}

      {isSeller && (status === 'cancelled' || status === 'rejected') && booking.event.status === 'published' ? (
        <Button variant="secondary" title={t('booking.bookAgain')} onPress={openEvent} />
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  pressed: { opacity: 0.7 },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
  },
  thumb: { width: 56, height: 56, borderRadius: Radius.sm },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  box: { gap: Spacing.xs, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: c.border },
  line: { flexDirection: 'row', alignItems: 'center' },
  total: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingTop: Spacing.xs },
  section: { gap: Spacing.sm },
  multiline: { minHeight: 120, textAlignVertical: 'top', paddingTop: Spacing.sm },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  itemThumb: { width: 48, height: 48, borderRadius: Radius.sm, backgroundColor: c.muted },
}));
