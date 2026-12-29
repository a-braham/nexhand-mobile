import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, ErrorView, ItemStatusBadge, LoadingView, Notice } from '@/components/common';
import { MarketRule, StallStatusBadge } from '@/components/market-bits';
import { Countdown } from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { confirm } from '@/lib/dialog';
import { eventsApi, kigaliDateFromToday } from '@/lib/events';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatDay, marketErrorMessage, stallReasonText, stallsApi } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Item, Stall, StallPeriod } from '@/lib/types';
import { StallFieldEditor } from '@/components/stall-label-editor';
import { makeStyles, useColors } from '@/lib/theme';

const PERIOD_TONE: Record<StallPeriod['status'], 'neutral' | 'brand' | 'warning' | 'info'> = {
  pending: 'warning',
  paid: 'info',
  settled: 'brand',
  refunded: 'neutral',
  cancelled: 'neutral',
};

/**
 * One market stall (API-M5.md §4), for the vendor or the market's organizer.
 * Vendor: what the status means, the hold + Pay (`POST /v1/stalls/{id}/pay`), paid through / grace,
 * the next month (`renewal` → `POST /v1/stalls/{id}/renew` → payment), the months, items at the
 * stall (attach / detach, failures listed), cancel (stays until paid_through; a month paid ahead is
 * refunded) and resume. Organizer: approve, reject with a reason, end with a reason.
 * `stall.updated` refreshes.
 */
export default function StallScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const me = useUser();
  const [stall, setStall] = useState<Stall | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState<'cancel' | 'reject' | 'end' | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await stallsApi.get(id);
      setStall(next);
      setError(null);
      if (next.vendor.id === me.id && (next.status === 'active' || next.status === 'grace')) {
        // The vendor's items at this market (one live stall per vendor per market).
        setItems((await eventsApi.items(next.market.id)).data);
      } else {
        setItems([]);
      }
    } catch (e) {
      setError(marketErrorMessage(t, e));
    }
  }, [id, me.id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if ((e.type === 'stall.updated' && e.stall_id === id) || e.type === 'resync') load();
  });

  if (!stall) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const isVendor = stall.vendor.id === me.id;
  const isOrganizer = stall.market.organizer.id === me.id;
  const status = stall.status;
  const live = status === 'active' || status === 'grace';
  const canCancel =
    isVendor && (status === 'pending_payment' || status === 'pending_approval' || status === 'grace' || (status === 'active' && !stall.cancel_at_period_end));
  // A month paid ahead of the current one (refunded if the vendor cancels now).
  const today = kigaliDateFromToday(0);
  const paidAhead = stall.periods.some((p) => p.status === 'paid' && !!p.starts_on && p.starts_on > today);

  const run = async (name: string, task: () => Promise<void>) => {
    setBusy(name);
    setActionError(null);
    try {
      await task();
    } catch (e) {
      setActionError(marketErrorMessage(t, e));
      if (isApiError(e) && e.status === 409) load();
    } finally {
      setBusy(null);
    }
  };

  const openPayment = (paymentId: string) => router.push({ pathname: '/payment/[id]', params: { id: paymentId } });

  /** First month: the open payment, or a new one while the hold lasts. */
  const pay = () =>
    run('pay', async () => {
      const result = await stallsApi.pay(stall.id);
      setStall(result.stall);
      if (result.payment) openPayment(result.payment.id);
    });

  /** The next month: the open renewal payment, or a new one. */
  const renew = () =>
    run('renew', async () => {
      const result = await stallsApi.renew(stall.id);
      setStall(result.stall);
      if (result.payment) openPayment(result.payment.id);
    });

  /** What cancelling does now, in words (API-M5.md §4 "Cancelling"). */
  const cancelConsequence = () => {
    if (status === 'pending_payment') return t('stall.cancel.unpaid');
    if (status === 'pending_approval') return t('stall.cancel.full');
    if (status === 'grace') return t('stall.cancel.grace');
    const through = formatDay(t, stall.paid_through);
    return paidAhead ? t('stall.cancel.activeAhead', { date: through }) : t('stall.cancel.active', { date: through });
  };

  const cancel = () =>
    run('cancel', async () => {
      const ok = await confirm(t('stall.cancel.title'), cancelConsequence(), {
        ok: t('stall.cancel.ok'),
        cancel: t('common.back'),
        destructive: true,
      });
      if (!ok) return;
      setStall(await stallsApi.cancel(stall.id, reason.trim() || undefined));
      setForm(null);
      setReason('');
    });

  const resume = () => run('resume', async () => setStall(await stallsApi.resume(stall.id)));
  const approve = () => run('approve', async () => setStall(await stallsApi.approve(stall.id)));

  const reject = () =>
    run('reject', async () => {
      const text = reason.trim();
      if (!text) throw new Error(t('organizer.rejectReasonRequired'));
      setStall(await stallsApi.reject(stall.id, text));
      setForm(null);
      setReason('');
    });

  const end = () =>
    run('end', async () => {
      const text = reason.trim();
      if (!text) throw new Error(t('organizer.rejectReasonRequired'));
      const ok = await confirm(t('stall.end.title'), t('stall.end.body'), {
        ok: t('stall.end.ok'),
        cancel: t('common.back'),
        destructive: true,
      });
      if (!ok) return;
      setStall(await stallsApi.end(stall.id, text));
      setForm(null);
      setReason('');
    });

  const detach = (item: Item) =>
    run(`detach-${item.id}`, async () => {
      const covered = item.covered_by === 'stall_subscription';
      const ok = await confirm(
        t('stall.items.detachTitle'),
        covered ? t('stall.items.detachCoveredBody') : t('yardSale.host.detachBody'),
        { ok: t('yardSale.host.detach'), cancel: t('common.cancel'), destructive: covered }
      );
      if (!ok) return;
      setStall(await stallsApi.detach(stall.id, item.id));
      setItems((list) => list.filter((i) => i.id !== item.id));
    });

  const openMarket = () => router.push({ pathname: '/market/[id]', params: { id: stall.market.id } });
  const explainKey = isVendor ? (`stall.explain.${status}` as const) : (`stall.explainOrg.${status}` as const);
  const renewal = stall.renewal;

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
      <Pressable accessibilityRole="link" onPress={openMarket} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        {stall.market.cover_url ? (
          <Image source={{ uri: stall.market.cover_url }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.empty]}>
            <Ionicons name="storefront-outline" size={22} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <Label style={styles.bold} numberOfLines={2}>
            {stall.market.title}
          </Label>
          {stall.market.venue ? (
            <Label variant="muted" numberOfLines={2}>
              {stall.market.venue.name} · {stall.market.venue.address}
            </Label>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
      </Pressable>
      <MarketRule recurrence={stall.market.recurrence} nextDay={stall.market.status === 'published' ? stall.market.next_day : null} />

      <View style={styles.statusRow}>
        <Label variant="subtitle" style={styles.fill}>
          {stall.label || stall.stall_type.name}
        </Label>
        <StallStatusBadge status={status} />
      </View>
      {/* D11: the vendor names the trader's sign, the organizer numbers the stall. */}
      {isVendor && status !== 'ended' && status !== 'cancelled' && status !== 'rejected' ? (
        <StallFieldEditor stall={stall} field="sign_name" onSaved={setStall} />
      ) : null}
      {isOrganizer && status !== 'ended' && status !== 'cancelled' && status !== 'rejected' ? (
        <StallFieldEditor stall={stall} field="number" onSaved={setStall} />
      ) : null}
      <Label>{t('market.perMonth', { amount: formatRwf(stall.price_rwf) })}</Label>
      <Label>{t(explainKey)}</Label>

      {isOrganizer && !isVendor ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/seller/[id]', params: { id: stall.vendor.id, name: stall.vendor.name ?? '' } })}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
          {stall.vendor.avatar_url ? (
            <Image source={{ uri: stall.vendor.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.empty]}>
              <Ionicons name="person" size={20} color={colors.inkMuted} />
            </View>
          )}
          <View style={styles.fill}>
            <Label variant="label">{t('stall.vendor')}</Label>
            <Label style={styles.bold}>{stall.vendor.name || t('chat.someone')}</Label>
            <Label variant="muted" style={styles.small}>
              {t('booking.itemCount', { count: stall.item_count })}
            </Label>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
        </Pressable>
      ) : null}

      {/* First month: the hold and the payment screen. */}
      {isVendor && status === 'pending_payment' ? (
        <Notice tone="warning">
          <Countdown until={stall.hold_expires_at} label={t('stall.holdLeft')} expired={t('stall.holdOver')} />
          <Label>{t('stall.holdHint')}</Label>
          <Button title={t('stall.pay', { amount: formatRwf(stall.price_rwf) })} onPress={pay} loading={busy === 'pay'} />
        </Notice>
      ) : null}
      {status === 'pending_approval' && stall.approval_due_at ? (
        <Label variant="muted">
          {t('stall.approvalDue', { time: formatDateTime(stall.approval_due_at, locale) })}
        </Label>
      ) : null}

      {/* Paid through, grace, leaving. */}
      {live && stall.paid_through ? (
        <View style={styles.box}>
          <Line label={t('stall.paidThrough')} value={formatDay(t, stall.paid_through)} bold />
          {status === 'grace' && stall.grace_until ? (
            <Line label={t('stall.graceUntil')} value={formatDay(t, stall.grace_until)} />
          ) : null}
          <Label variant="muted" style={styles.small}>
            {t('stall.paidThroughHint')}
          </Label>
        </View>
      ) : null}
      {status === 'grace' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('stall.graceTitle')}</Label>
          <Label>{t('stall.graceBody', { date: formatDay(t, stall.grace_until) })}</Label>
        </Notice>
      ) : null}
      {stall.cancel_at_period_end && live ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('stall.leavingTitle', { date: formatDay(t, stall.paid_through) })}</Label>
          <Label>{t('stall.leavingBody')}</Label>
          {isVendor ? <Button variant="secondary" title={t('stall.resume')} onPress={resume} loading={busy === 'resume'} /> : null}
        </Notice>
      ) : null}

      {/* The next month. */}
      {isVendor && renewal && !stall.cancel_at_period_end ? (
        <Notice tone={status === 'grace' ? 'danger' : 'info'}>
          <Label variant="label">{t('stall.renewal.title')}</Label>
          <Label>
            {t('stall.renewal.period', {
              from: formatDay(t, renewal.starts_on),
              to: formatDay(t, renewal.ends_on),
              amount: formatRwf(renewal.amount_rwf),
            })}
          </Label>
          <Label variant="muted">{t('stall.renewal.due', { date: formatDay(t, renewal.due_on) })}</Label>
          <Button
            title={renewal.pending_payment_id ? t('stall.renewal.continue') : t('stall.renewal.pay', { amount: formatRwf(renewal.amount_rwf) })}
            onPress={renew}
            loading={busy === 'renew'}
          />
        </Notice>
      ) : null}
      {isVendor && status === 'active' && !renewal && !stall.cancel_at_period_end ? (
        <Label variant="muted">{t('stall.renewal.none')}</Label>
      ) : null}

      {/* Ended. */}
      {status === 'ended' ? (
        <Notice tone="info">
          <Label style={styles.bold}>
            {stall.ended_by && ['vendor', 'organizer', 'staff', 'system'].includes(stall.ended_by)
              ? t(`stall.endedBy.${stall.ended_by as 'vendor' | 'organizer' | 'staff' | 'system'}`)
              : t('stallStatus.ended')}
            {stall.ended_at ? ` · ${formatDateTime(stall.ended_at, locale)}` : ''}
          </Label>
          {stall.end_reason ? <Label>{stallReasonText(t, stall.end_reason)}</Label> : null}
          {isVendor ? <Label>{t('stall.leftovers')}</Label> : null}
        </Notice>
      ) : null}
      {status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('stallStatus.cancelled')}</Label>
          {stall.end_reason ? <Label>{stallReasonText(t, stall.end_reason)}</Label> : null}
          <Label>{t('booking.refundsGoOut')}</Label>
        </Notice>
      ) : null}
      {status === 'rejected' ? (
        <Notice tone="danger">
          <Label style={styles.bold}>{t('stall.rejectedTitle')}</Label>
          {stall.rejected_reason ? <Label>{stallReasonText(t, stall.rejected_reason)}</Label> : null}
          <Label>{t('booking.refundsGoOut')}</Label>
        </Notice>
      ) : null}

      {/* Months. */}
      {stall.periods.length ? (
        <View style={styles.section}>
          <Label variant="subtitle">{t('stall.months')}</Label>
          {stall.periods.map((period) => (
            <View key={period.id} style={styles.period}>
              <View style={styles.fill}>
                <Label>
                  {period.starts_on && period.ends_on
                    ? t('stall.periodRange', { from: formatDay(t, period.starts_on), to: formatDay(t, period.ends_on) })
                    : t('stall.firstMonth')}
                </Label>
                <Label variant="muted" style={styles.small}>
                  {formatRwf(period.fee_rwf)}
                  {period.settled_at
                    ? ` · ${formatDateTime(period.settled_at, locale)}`
                    : period.refunded_at
                      ? ` · ${formatDateTime(period.refunded_at, locale)}`
                      : period.paid_at
                        ? ` · ${formatDateTime(period.paid_at, locale)}`
                        : ''}
                </Label>
              </View>
              <Badge label={t(`periodStatus.${period.status}`)} tone={PERIOD_TONE[period.status] ?? 'neutral'} />
            </View>
          ))}
          <Label variant="muted" style={styles.small}>
            {isVendor ? t('stall.monthsHint') : t('stall.monthsHintOrg')}
          </Label>
        </View>
      ) : null}

      {/* Items at the stall. */}
      {isVendor && live ? (
        <View style={styles.section}>
          <Label variant="subtitle">{t('stall.items.title', { count: items.length })}</Label>
          <Label variant="muted">{t('stall.items.hint')}</Label>
          {items.length === 0 ? <Label variant="muted">{t('yardSale.host.noItems')}</Label> : null}
          {items.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              {item.photos[0] ? (
                <Image source={{ uri: item.photos[0].url }} style={styles.itemThumb} contentFit="cover" />
              ) : (
                <View style={styles.itemThumb} />
              )}
              <Pressable style={styles.fill} onPress={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })}>
                <Label numberOfLines={1}>{item.title}</Label>
                <Label variant="muted" style={styles.small}>
                  {formatRwf(item.price_rwf)}
                </Label>
                <ItemStatusBadge status={item.status} />
              </Pressable>
              <Button
                variant="link"
                title={t('yardSale.host.detach')}
                onPress={() => detach(item)}
                loading={busy === `detach-${item.id}`}
              />
            </View>
          ))}
          <Button
            variant="secondary"
            title={t('yardSale.host.addItems')}
            onPress={() => router.push({ pathname: '/my-yard-sales/attach', params: { stallId: stall.id, eventId: stall.market.id } })}
          />
        </View>
      ) : null}

      {actionError ? <Label variant="error">{actionError}</Label> : null}

      {/* Organizer: approve or reject a request; end a running stall. */}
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
            {t('stall.rejectHint')}
          </Label>
        </View>
      ) : null}
      {isOrganizer && live ? (
        form === 'end' ? (
          <View style={styles.section}>
            <Label variant="label">{t('stall.end.reason')}</Label>
            <Input value={reason} onChangeText={setReason} maxLength={500} placeholder={t('stall.end.reason')} />
            <Label variant="muted">{t('stall.end.body')}</Label>
            <Button variant="danger" title={t('stall.end.ok')} onPress={end} loading={busy === 'end'} />
            <Button variant="link" title={t('common.back')} onPress={() => setForm(null)} />
          </View>
        ) : (
          <Button variant="link" title={t('stall.end.button')} onPress={() => setForm('end')} />
        )
      ) : null}

      {canCancel ? (
        form === 'cancel' ? (
          <View style={styles.section}>
            <Label variant="label">{t('booking.cancel.reason')}</Label>
            <Input value={reason} onChangeText={setReason} maxLength={500} placeholder={t('common.optional')} />
            <Label variant="muted">{cancelConsequence()}</Label>
            <Button variant="danger" title={t('stall.cancel.ok')} onPress={cancel} loading={busy === 'cancel'} />
            <Button variant="link" title={t('common.back')} onPress={() => setForm(null)} />
          </View>
        ) : (
          <Button variant="link" title={t('stall.cancel.button')} onPress={() => setForm('cancel')} />
        )
      ) : null}

      {isVendor && !live && status !== 'pending_payment' && status !== 'pending_approval' && stall.market.status === 'published' ? (
        <Button variant="secondary" title={t('stall.takeAgain')} onPress={openMarket} />
      ) : null}
    </ScrollView>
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
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  pressed: { opacity: 0.7 },
  card: {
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
  section: { gap: Spacing.sm },
  period: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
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
