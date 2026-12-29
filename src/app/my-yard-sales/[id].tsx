import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { ErrorView, ItemStatusBadge, LoadingView, Notice } from '@/components/common';
import { EventStatusBadge, LiveBadge, ScheduleLines } from '@/components/event-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { usePricing } from '@/lib/catalog';
import { confirm, notify } from '@/lib/dialog';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { EventStatus, Item, SaleEvent } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const EDITABLE: EventStatus[] = ['draft', 'in_review', 'pending_payment', 'published'];
const DELETABLE: EventStatus[] = ['draft', 'in_review', 'pending_payment'];
const PUBLIC: EventStatus[] = ['published', 'ended', 'cancelled'];

/**
 * Host view of one yard sale (API-M3.md): status and what to do next, publish and pay the Yard
 * Sale Pass, "Open now", items (attach / detach), edit, cancel with a reason, delete a draft.
 */
export default function HostYardSaleScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const pricing = usePricing();
  const me = useUser();
  const [event, setEvent] = useState<SaleEvent | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ message: string; code?: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [next, attached] = await Promise.all([eventsApi.get(id), eventsApi.allItems(id)]);
      // Host notifications (`event.published`, …) don't say the type: pop-ups have the organizer view
      // (and a seller's item at a pop-up links here too: they get the public page).
      if (next.type === 'pop_up') {
        if (next.host.id === me.id) router.replace({ pathname: '/organizer/[id]', params: { id } });
        else router.replace({ pathname: '/pop-up/[id]', params: { id } });
        return;
      }
      if (next.type === 'market') {
        if (next.host.id === me.id) router.replace({ pathname: '/organizer/market/[id]', params: { id } });
        else router.replace({ pathname: '/market/[id]', params: { id } });
        return;
      }
      setEvent(next);
      setItems(attached);
      setError(null);
    } catch (e) {
      setError(eventErrorMessage(t, e));
    }
  }, [id, me.id, t]);

  // Reload when coming back from edit, attach or payment.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if ((e.type === 'event.updated' && e.event_id === id) || e.type === 'resync') load();
  });

  if (!event) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const status = event.status;
  const pass = pricing.data?.yard_sale;

  const run = async (name: string, task: () => Promise<void>) => {
    setBusy(name);
    setActionError(null);
    try {
      await task();
    } catch (e) {
      setActionError({ message: eventErrorMessage(t, e), code: isApiError(e) ? e.code : undefined });
      if (isApiError(e) && e.status === 409) load();
    } finally {
      setBusy(null);
    }
  };

  const publish = () =>
    run('publish', async () => {
      const result = await eventsApi.publish(event.id);
      setEvent(result.event);
      if (result.payment) {
        router.push({ pathname: '/payment/[id]', params: { id: result.payment.id } });
        return;
      }
      if (result.event.status === 'published') notify(t('yardSale.host.liveTitle'), t('yardSale.host.liveBody'));
      await load();
    });

  const pay = () => {
    if (event.pending_payment_id) router.push({ pathname: '/payment/[id]', params: { id: event.pending_payment_id } });
    else publish();
  };

  const setOpen = (open: boolean) =>
    run('open', async () => {
      setEvent(await eventsApi.setOpen(event.id, open));
    });

  const cancel = () =>
    run('cancel', async () => {
      const ok = await confirm(t('yardSale.host.cancelTitle'), t('yardSale.host.cancelBody'), {
        ok: t('yardSale.host.cancelOk'),
        cancel: t('common.back'),
        destructive: true,
      });
      if (!ok) return;
      setEvent(await eventsApi.cancel(event.id, cancelReason.trim()));
      setCancelling(false);
      await load();
    });

  const remove = () =>
    run('delete', async () => {
      const ok = await confirm(t('yardSale.host.deleteTitle'), t('yardSale.host.deleteBody'), {
        ok: t('yardSale.host.delete'),
        cancel: t('common.cancel'),
        destructive: true,
      });
      if (!ok) return;
      await eventsApi.remove(event.id);
      router.back();
    });

  const detach = (item: Item) =>
    run(`detach-${item.id}`, async () => {
      const passCovered = status === 'published' && item.covered_by === 'yard_sale_pass';
      const ok = await confirm(
        t('yardSale.host.detachTitle'),
        passCovered ? t('yardSale.host.detachPassBody') : t('yardSale.host.detachBody'),
        { ok: t('yardSale.host.detach'), cancel: t('common.cancel') }
      );
      if (!ok) return;
      setEvent(await eventsApi.detach(event.id, item.id));
      setItems((list) => list.filter((i) => i.id !== item.id));
    });

  const editable = EDITABLE.includes(status);
  const canAttach = editable;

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
      <View style={styles.header}>
        {event.cover_url ? (
          <Image source={{ uri: event.cover_url }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.noThumb]}>
            <Ionicons name="storefront-outline" size={28} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <Label variant="subtitle" numberOfLines={2}>
            {event.title}
          </Label>
          <View style={styles.badges}>
            <EventStatusBadge status={status} />
            <LiveBadge openNow={event.open_now} sessionNow={event.session_now} />
          </View>
        </View>
      </View>

      {/* What this status means and what to do next */}
      {status === 'draft' ? (
        <Notice tone="info">
          <Label style={styles.bold}>{t('yardSale.host.checklist')}</Label>
          <Check ok={!!event.cover_url} label={t('yardSale.host.checkCover')} />
          <Check ok={items.length > 0} label={t('yardSale.host.checkItems')} />
          <Check ok={!!event.address} label={t('yardSale.host.checkPlace')} />
          {pass ? (
            <Label>
              {pass.pass_fee_rwf > 0
                ? t('yardSale.passLine', { amount: formatRwf(pass.pass_fee_rwf), items: pass.max_items })
                : t('yardSale.passFree', { items: pass.max_items })}
            </Label>
          ) : null}
        </Notice>
      ) : null}
      {status === 'in_review' ? (
        <Notice tone="info">
          <Label>{t('yardSale.host.inReview')}</Label>
        </Notice>
      ) : null}
      {status === 'pending_payment' ? (
        <Notice tone="warning">
          <Label>{t('yardSale.host.pendingPayment')}</Label>
        </Notice>
      ) : null}
      {status === 'published' ? (
        <View style={styles.openBox}>
          <View style={styles.switchRow}>
            <View style={styles.fill}>
              <Label style={styles.bold}>{t('yardSale.openNow')}</Label>
              <Label variant="muted" style={styles.small}>
                {t('yardSale.host.openHint')}
              </Label>
            </View>
            <Switch
              value={event.open_now}
              onValueChange={setOpen}
              disabled={busy === 'open'}
              trackColor={{ true: colors.primary }}
              accessibilityLabel={t('yardSale.openNow')}
            />
          </View>
          <Label variant="muted">{t('yardSale.going', { count: event.rsvp_count })}</Label>
        </View>
      ) : null}
      {status === 'ended' ? (
        <Notice tone="info">
          <Label>
            {t('yardSale.host.ended', {
              date: formatDateTime(event.ended_at ?? event.ends_at, locale),
              days: pass?.leftover_grace_days ?? 14,
            })}
          </Label>
        </Notice>
      ) : null}
      {status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('yardSale.cancelledTitle')}</Label>
          {event.cancel_reason ? <Label>{event.cancel_reason}</Label> : null}
          <Label>{t('yardSale.host.cancelledLeftovers')}</Label>
        </Notice>
      ) : null}
      {status === 'removed' ? (
        <Notice tone="danger">
          <Label>{t('yardSale.host.removed', { reason: event.removed_reason ?? '—' })}</Label>
        </Notice>
      ) : null}

      {actionError ? (
        <Notice tone="danger">
          <Label>{actionError.message}</Label>
          {actionError.code === 'profile_incomplete' ? (
            <Button variant="link" title={t('listing.goToProfile')} onPress={() => router.navigate('/profile')} />
          ) : null}
          {actionError.code === 'cover_required' || actionError.code === 'schedule_invalid' ? (
            <Button
              variant="link"
              title={t('yardSale.host.edit')}
              onPress={() => router.push({ pathname: '/my-yard-sales/edit/[id]', params: { id: event.id } })}
            />
          ) : null}
          {actionError.code === 'items_required' ? (
            <Button
              variant="link"
              title={t('yardSale.host.addItems')}
              onPress={() => router.push({ pathname: '/my-yard-sales/attach', params: { eventId: event.id } })}
            />
          ) : null}
        </Notice>
      ) : null}

      <View style={styles.actions}>
        {status === 'draft' ? (
          <Button title={t('yardSale.host.publish')} onPress={publish} loading={busy === 'publish'} />
        ) : null}
        {status === 'pending_payment' ? (
          <Button title={t('yardSale.host.payPass')} onPress={pay} loading={busy === 'publish'} />
        ) : null}
        {PUBLIC.includes(status) ? (
          <Button
            variant="secondary"
            title={t('yardSale.host.viewPublic')}
            onPress={() => router.push({ pathname: '/yard-sale/[id]', params: { id: event.id } })}
          />
        ) : null}
        {editable ? (
          <Button
            variant="secondary"
            title={t('yardSale.host.edit')}
            onPress={() => router.push({ pathname: '/my-yard-sales/edit/[id]', params: { id: event.id } })}
          />
        ) : null}
      </View>

      <Label variant="label">{t('yardSale.form.schedule')}</Label>
      <ScheduleLines schedule={event.schedule} />

      <Label variant="label">{t('yardSale.address')}</Label>
      <Label>{event.address ?? '—'}</Label>
      <Label variant="muted">
        {t('sell.sectorFound', { sector: event.sector, district: event.district })} · {t('yardSale.host.addressPrivate')}
      </Label>

      {/* Items */}
      <View style={styles.itemsHead}>
        <Label variant="subtitle" style={styles.fill}>
          {t('yardSale.host.items', { count: items.length })}
        </Label>
        {canAttach ? (
          <Button
            variant="link"
            title={t('yardSale.host.addItems')}
            onPress={() => router.push({ pathname: '/my-yard-sales/attach', params: { eventId: event.id } })}
          />
        ) : null}
      </View>
      {status === 'draft' || status === 'pending_payment' ? (
        <Label variant="muted" style={styles.small}>
          {t('yardSale.host.itemsHint')}
        </Label>
      ) : null}
      {items.length === 0 ? <Label variant="muted">{t('yardSale.host.noItems')}</Label> : null}
      {items.map((item) => (
        <View key={item.id} style={styles.itemRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })}
            style={styles.itemMain}>
            {item.photos[0] ? (
              <Image source={{ uri: item.photos[0].url }} style={styles.itemThumb} contentFit="cover" />
            ) : (
              <View style={[styles.itemThumb, styles.noThumb]} />
            )}
            <View style={styles.fill}>
              <Label numberOfLines={1}>{item.title}</Label>
              <Label variant="muted" style={styles.small}>
                {formatRwf(item.price_rwf)}
              </Label>
              <ItemStatusBadge status={item.status} />
            </View>
          </Pressable>
          {canAttach ? (
            <Button
              variant="link"
              title={t('yardSale.host.detach')}
              onPress={() => detach(item)}
              loading={busy === `detach-${item.id}`}
            />
          ) : null}
        </View>
      ))}

      {/* Cancel / delete */}
      {status === 'published' ? (
        cancelling ? (
          <View style={styles.cancelBox}>
            <Label variant="label">{t('yardSale.host.cancelReason')}</Label>
            <Input
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder={t('common.optional')}
              maxLength={300}
              multiline
              style={styles.multiline}
            />
            <Label variant="muted" style={styles.small}>
              {t('yardSale.host.cancelBody')}
            </Label>
            <Button variant="danger" title={t('yardSale.host.cancelOk')} onPress={cancel} loading={busy === 'cancel'} />
            <Button variant="link" title={t('common.back')} onPress={() => setCancelling(false)} />
          </View>
        ) : (
          <Button variant="danger" title={t('yardSale.host.cancelSale')} onPress={() => setCancelling(true)} />
        )
      ) : null}
      {DELETABLE.includes(status) ? (
        <Button variant="danger" title={t('yardSale.host.delete')} onPress={remove} loading={busy === 'delete'} />
      ) : null}
    </ScrollView>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.check}>
      <Ionicons
        name={ok ? 'checkmark-circle' : 'ellipse-outline'}
        size={18}
        color={ok ? colors.primary : colors.inkMuted}
      />
      <Label style={styles.fill}>{label}</Label>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  header: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  thumb: { width: 88, height: 88, borderRadius: Radius.md, backgroundColor: c.muted },
  noThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.muted },
  fill: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.xs },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  check: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  openBox: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: c.muted },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  actions: { gap: Spacing.sm },
  itemsHead: { flexDirection: 'row', alignItems: 'center' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  itemThumb: { width: 56, height: 56, borderRadius: Radius.sm, backgroundColor: c.muted },
  cancelBox: { gap: Spacing.sm },
  multiline: { minHeight: 72, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
