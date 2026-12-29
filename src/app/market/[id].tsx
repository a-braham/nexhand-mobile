import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { AreaMap } from '@/components/area-map';
import { EmptyView, ErrorView, IconButton, LoadingView, Notice } from '@/components/common';
import { EventStatusBadge, LiveBadge } from '@/components/event-bits';
import { ItemFeed } from '@/components/item-feed';
import { MarketDays, MarketRule, StallStatusBadge, StallTypeRow, VendorRow } from '@/components/market-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { usePricing } from '@/lib/catalog';
import { useNow } from '@/lib/clock';
import { confirm, notify } from '@/lib/dialog';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { mapsUrl } from '@/lib/location';
import { marketErrorMessage, stallsApi, upcomingMarketDays } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import { useRequireLogin } from '@/lib/require-login';
import { EMPTY_FILTERS, eventItemsFilter } from '@/lib/search';
import type { SaleEvent, TableType } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Defaults from API-M5.md when `GET /v1/pricing` → `market` hasn't loaded. */
const HOLD_MINUTES = 30;
const GRACE_DAYS = 3;

/**
 * Public market page (API-M5.md §3, `GET /v1/events/{id}`, login optional): the weekly rule in words,
 * the next day and the coming days (cancelled ones marked), venue with its address and pin,
 * organizer, stall types with **Take a stall**, the viewer's stall, the vendors (→ storefronts),
 * RSVP, and the items vendors bring (Meilisearch `items`, `event.id = "…"`).
 * Refreshes on `event.updated` and `stall.updated`.
 */
export default function MarketScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const pricing = usePricing();
  const now = useNow(true, 60_000);
  const [event, setEvent] = useState<SaleEvent | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await eventsApi.get(id);
      if (next.type !== 'market') {
        router.replace({ pathname: next.type === 'pop_up' ? '/pop-up/[id]' : '/yard-sale/[id]', params: { id } });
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
      (e.type === 'stall.updated' && e.event_id === id)
    ) {
      load();
    }
  });

  const extraFilter = useMemo(() => eventItemsFilter(id), [id]);
  const days = useMemo(() => (event ? upcomingMarketDays(event, now) : []), [event, now]);

  if (error && event === undefined) return <ErrorView message={error} onRetry={load} />;
  if (event === undefined) return <LoadingView />;
  if (event === null) {
    return (
      <EmptyView
        icon="eye-off-outline"
        title={t('market.unavailable')}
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
  const myStall = event.my_stall;
  const canTake = live && event.bookings_open && !mine && !myStall;
  const holdMinutes = pricing.data?.market.hold_minutes ?? HOLD_MINUTES;
  const graceDays = pricing.data?.market.grace_days ?? GRACE_DAYS;

  const take = (table: TableType) =>
    requireLogin(async () => {
      const lines = [
        t('market.takeConfirm.fee', { amount: formatRwf(table.price_rwf) }),
        table.price_rwf > 0 ? t('market.takeConfirm.hold', { minutes: holdMinutes }) : null,
        event.booking_mode === 'approval' ? t('market.takeConfirm.approval') : null,
        t('market.takeConfirm.months', { days: graceDays }),
        t('market.takeConfirm.cancel'),
      ].filter(Boolean);
      const ok = await confirm(t('market.takeConfirm.title', { stall: table.name }), lines.join('\n\n'), {
        ok: table.price_rwf > 0 ? t('market.takeConfirm.pay') : t('market.take'),
        cancel: t('common.cancel'),
      });
      if (!ok) return;
      setBusy(`take-${table.id}`);
      try {
        const result = await stallsApi.subscribe(event.id, table.id);
        if (result.payment) router.push({ pathname: '/payment/[id]', params: { id: result.payment.id } });
        else router.push({ pathname: '/stalls/[id]', params: { id: result.stall.id } });
      } catch (e) {
        notify(t('common.error'), marketErrorMessage(t, e));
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
    const url = Linking.createURL(`/market/${event.id}`);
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

  const vendors = event.vendors ?? [];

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
          <Label style={styles.bold}>{t('market.cancelledTitle')}</Label>
          {event.cancel_reason ? <Label>{event.cancel_reason}</Label> : null}
        </Notice>
      ) : null}
      {event.status === 'ended' ? (
        <Notice tone="info">
          <Label>{t('market.endedBody')}</Label>
        </Notice>
      ) : null}

      <MarketRule recurrence={event.recurrence} nextDay={live ? event.next_day : null} />

      {myStall ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/stalls/[id]', params: { id: myStall.id } })}
          style={({ pressed }) => [styles.myStall, pressed && styles.pressed]}>
          <Ionicons name="storefront" size={22} color={colors.primaryStrong} />
          <View style={styles.fill}>
            <Label style={styles.bold}>{t('market.yourStall')}</Label>
            <StallStatusBadge status={myStall.status} />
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

      {live ? (
        <>
          <Label variant="subtitle">{t('market.days')}</Label>
          <MarketDays days={days} />
        </>
      ) : null}

      <Label variant="subtitle">{t('market.stallTypes')}</Label>
      {live ? (
        <Label variant="muted">
          {event.bookings_open ? t('market.stallsOpen') : t('market.stallsClosed')}
          {event.bookings_open && event.booking_mode === 'approval' ? ` ${t('market.approvalMode')}` : ''}
        </Label>
      ) : null}
      {(event.tables ?? []).map((table) => (
        <StallTypeRow
          key={table.id}
          table={table}
          canTake={canTake}
          onTake={() => take(table)}
          taking={busy === `take-${table.id}`}
        />
      ))}
      {canTake ? (
        <Label variant="muted" style={styles.small}>
          {t('market.takeHint')}
        </Label>
      ) : null}

      <Label variant="subtitle">{t('market.vendors', { count: vendors.length })}</Label>
      {vendors.length === 0 ? <Label variant="muted">{t('market.noVendors')}</Label> : null}
      {vendors.map((vendor) => (
        <VendorRow key={vendor.user.id} vendor={vendor} />
      ))}

      {!mine ? <Button variant="link" title={t('market.report')} onPress={report} /> : null}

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
        emptyBody={t('market.noItemsHint')}
      />
      <View style={styles.footer}>
        {mine ? (
          <Button
            title={t('popUp.manage')}
            onPress={() => router.push({ pathname: '/organizer/market/[id]', params: { id: event.id } })}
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
              {t('market.rsvpHint')}
            </Label>
          </>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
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
  myStall: {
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
  footer: {
    padding: Spacing.md,
    gap: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
}));
