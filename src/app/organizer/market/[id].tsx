import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';

import { Chip, EmptyView, ErrorView, LoadingView, Notice } from '@/components/common';
import { EventStatusBadge } from '@/components/event-bits';
import { MarketDays, MarketRule, StallRow } from '@/components/market-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { openOrganizerConsole } from '@/lib/bookings';
import { useNow } from '@/lib/clock';
import { confirm, notify } from '@/lib/dialog';
import { eventsApi } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatDay, marketErrorMessage, marketsApi, stallsApi, upcomingMarketDays, type MarketDay } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import type { SaleEvent, Stall, StallStatus } from '@/lib/types';
import { StallFieldEditor } from '@/components/stall-label-editor';
import { makeStyles, useColors } from '@/lib/theme';

/** Stall filters on the organizer view (null = all). */
const FILTERS: (StallStatus | null)[] = [null, 'pending_approval', 'active', 'grace', 'ended', 'rejected'];

/**
 * Organizer view of one market (API-M5.md §3–4): status, the weekly rule and the coming days with
 * **Cancel this day**, the market summary (stalls by status, monthly fees, held, settled, 15 %
 * commission, paid out), and the stalls (`GET /v1/events/{id}/stalls`) with Approve on requests; a
 * stall opens the stall screen with approve / reject / end. Creating the market and editing its rule,
 * venue and stall types stays on the web console.
 */
export default function OrganizerMarketScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const now = useNow(true, 60_000);
  const [event, setEvent] = useState<SaleEvent | null>(null);
  const [filter, setFilter] = useState<StallStatus | null>(null);
  const [stalls, setStalls] = useState<Stall[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [approving, setApproving] = useState<string | null>(null);
  const [cancelDay, setCancelDay] = useState<MarketDay | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const [next, page] = await Promise.all([eventsApi.get(id), stallsApi.forEvent(id, { status: filter, limit: 30 })]);
      if (gen !== generation.current) return;
      setEvent(next);
      setStalls(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(marketErrorMessage(t, e));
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
      (e.type === 'stall.updated' && e.event_id === id)
    ) {
      load();
    }
  });

  const days = useMemo(() => (event ? upcomingMarketDays(event, now, 12) : []), [event, now]);

  if (!event) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await stallsApi.forEvent(id, { status: filter, cursor, limit: 30 });
      if (gen !== generation.current) return;
      setStalls((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const approve = async (stall: Stall) => {
    setApproving(stall.id);
    try {
      const next = await stallsApi.approve(stall.id);
      setStalls((list) => (list ?? []).map((s) => (s.id === next.id ? next : s)));
    } catch (e) {
      notify(t('common.error'), marketErrorMessage(t, e));
      load();
    } finally {
      setApproving(null);
    }
  };

  const confirmCancelDay = async () => {
    if (!cancelDay) return;
    const day = cancelDay;
    const ok = await confirm(t('market.cancelDayTitle', { day: formatDay(t, day.date) }), t('market.cancelDayBody'), {
      ok: t('market.cancelDay'),
      cancel: t('common.back'),
      destructive: true,
    });
    if (!ok) return;
    setCancelling(day.date);
    try {
      setEvent(await marketsApi.cancelDay(event.id, day.date, cancelReason.trim() || undefined));
      setCancelDay(null);
      setCancelReason('');
    } catch (e) {
      notify(t('common.error'), marketErrorMessage(t, e));
      load();
    } finally {
      setCancelling(null);
    }
  };

  const summary = event.market_summary;
  const live = event.status === 'published';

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
      <MarketRule recurrence={event.recurrence} nextDay={live ? event.next_day : null} />

      {event.status === 'draft' || event.status === 'in_review' ? (
        <Notice tone="info">
          <Label>{event.status === 'draft' ? t('organizer.marketDraftHint') : t('organizer.inReviewHint')}</Label>
        </Notice>
      ) : null}
      {event.status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('market.cancelledTitle')}</Label>
          {event.cancel_reason ? <Label>{event.cancel_reason}</Label> : null}
          <Label>{t('organizer.marketCancelledRefunds')}</Label>
        </Notice>
      ) : null}
      {event.status === 'removed' ? (
        <Notice tone="danger">
          <Label>{t('yardSale.host.removed', { reason: event.removed_reason ?? '' })}</Label>
        </Notice>
      ) : null}

      {summary ? (
        <View style={styles.box}>
          <Label variant="label">{t('organizer.summary')}</Label>
          <Line label={t('organizer.stallsTaken')} value={`${summary.stalls_taken} / ${summary.stalls_total}`} />
          <Line label={t('stallStatus.active')} value={String(summary.stalls.active)} />
          {summary.stalls.grace ? <Line label={t('stallStatus.grace')} value={String(summary.stalls.grace)} /> : null}
          {summary.stalls.pending_approval ? (
            <Line label={t('stallStatus.pending_approval')} value={String(summary.stalls.pending_approval)} />
          ) : null}
          {summary.stalls.pending_payment ? (
            <Line label={t('stallStatus.pending_payment')} value={String(summary.stalls.pending_payment)} />
          ) : null}
          <Line label={t('organizer.monthlyFees')} value={formatRwf(summary.monthly_fees_rwf)} bold />
          <Line label={t('organizer.feesHeld')} value={formatRwf(summary.fees_held_rwf)} />
          <Line label={t('organizer.feesSettled')} value={formatRwf(summary.fees_settled_rwf)} />
          <Line label={t('organizer.commission')} value={`− ${formatRwf(summary.commission_rwf)}`} />
          <Line label={t('organizer.paidOut')} value={formatRwf(summary.paid_out_rwf)} bold />
          <Label variant="muted" style={styles.small}>
            {t('organizer.marketSettleHint')}
          </Label>
        </View>
      ) : null}

      <View style={styles.row}>
        <View style={styles.fill}>
          <Button
            variant="secondary"
            title={t('yardSale.host.viewPublic')}
            onPress={() => router.push({ pathname: '/market/[id]', params: { id: event.id } })}
          />
        </View>
        <View style={styles.fill}>
          <Button variant="secondary" title={t('organizer.editOnWeb')} onPress={() => openOrganizerConsole()} />
        </View>
      </View>
      <Label variant="muted" style={styles.small}>
        {t('organizer.marketWebOnly')}
      </Label>

      {live ? (
        <>
          <Label variant="subtitle">{t('market.days')}</Label>
          <MarketDays days={days} onCancel={(day) => setCancelDay(day)} cancelling={cancelling} />
          {cancelDay ? (
            <View style={styles.cancelBox}>
              <Label style={styles.bold}>{t('market.cancelDayTitle', { day: formatDay(t, cancelDay.date) })}</Label>
              <Label variant="muted">{t('market.cancelDayBody')}</Label>
              <Input value={cancelReason} onChangeText={setCancelReason} maxLength={500} placeholder={t('market.cancelDayReason')} />
              <Button variant="danger" title={t('market.cancelDay')} onPress={confirmCancelDay} loading={!!cancelling} />
              <Button variant="link" title={t('common.back')} onPress={() => setCancelDay(null)} />
            </View>
          ) : null}
        </>
      ) : null}

      <Label variant="subtitle">{t('organizer.stalls')}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {FILTERS.map((f) => (
          <Chip
            key={f ?? 'all'}
            label={f ? t(`stallStatus.${f}`) : t('category.all')}
            selected={filter === f}
            onPress={() => {
              if (f === filter) return;
              setFilter(f);
              setStalls(null);
            }}
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      data={stalls ?? []}
      keyExtractor={(s) => s.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={header}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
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
      }
      ListEmptyComponent={
        stalls ? (
          <EmptyView icon="storefront-outline" title={t('organizer.noStalls')} />
        ) : (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
      renderItem={({ item }) => (
        <View>
          <StallRow
            stall={item}
            side="organizer"
            onPress={() => router.push({ pathname: '/stalls/[id]', params: { id: item.id } })}
            onApprove={() => approve(item)}
            approving={approving === item.id}
          />
          {/* D11: the organizer numbers the stalls of their market. */}
          {item.status !== 'ended' && item.status !== 'cancelled' && item.status !== 'rejected' ? (
            <View style={styles.numberRow}>
              <StallFieldEditor
                compact
                stall={item}
                field="number"
                onSaved={(updated) => setStalls((list) => list?.map((s) => (s.id === updated.id ? updated : s)) ?? list)}
              />
            </View>
          ) : null}
        </View>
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
  numberRow: { paddingLeft: 64, paddingBottom: Spacing.sm },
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
  cancelBox: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: c.border },
  line: { flexDirection: 'row', alignItems: 'center' },
  loading: { marginVertical: Spacing.lg },
}));
