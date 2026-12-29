import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { AreaMap } from '@/components/area-map';
import { EmptyView, ErrorView, IconButton, LoadingView, Notice } from '@/components/common';
import { EventStatusBadge, LiveBadge, ScheduleLines } from '@/components/event-bits';
import { ItemFeed } from '@/components/item-feed';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { notify } from '@/lib/dialog';
import { usePricing } from '@/lib/catalog';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { mapsUrl } from '@/lib/location';
import { useRealtimeEvent } from '@/lib/realtime';
import { useRequireLogin } from '@/lib/require-login';
import { EMPTY_FILTERS, eventItemsFilter } from '@/lib/search';
import type { SaleEvent } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * Public yard sale page (API-M3.md, `GET /v1/events/{id}`, login optional): cover, schedule in
 * Kigali time, approximate area, the exact address for those allowed to see it, host, RSVP, and
 * the items at the sale (Meilisearch `items`, `event.id = "…"`). Refreshes on `event.updated`.
 */
export default function YardSaleScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  // `event.starting` goes out this long before the start (`events.reminder_hours`, M6a.1).
  const reminderHours = usePricing().data?.events.reminder_hours;
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [event, setEvent] = useState<SaleEvent | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await eventsApi.get(id);
      // Links and notifications for events don't say the type: pop-ups have their own page.
      if (next.type === 'pop_up') {
        router.replace({ pathname: '/pop-up/[id]', params: { id } });
        return;
      }
      if (next.type === 'market') {
        router.replace({ pathname: '/market/[id]', params: { id } });
        return;
      }
      setEvent(next);
      setError(null);
    } catch (e) {
      if (isApiError(e, 'not_found') || (isApiError(e) && e.status === 404)) setEvent(null);
      else setError(eventErrorMessage(t, e));
    }
  }, [id, t]);

  // Focus also follows closing the login modal (the address and `rsvped` depend on the viewer).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if ((e.type === 'event.updated' && e.event_id === id) || e.type === 'resync') load();
  });

  const extraFilter = useMemo(() => eventItemsFilter(id), [id]);

  if (error && event === undefined) return <ErrorView message={error} onRetry={load} />;
  if (event === undefined) return <LoadingView />;
  if (event === null) {
    return (
      <EmptyView
        icon="eye-off-outline"
        title={t('yardSale.unavailable')}
        body={t('yardSale.unavailableHint')}
        action={<Button variant="link" title={t('common.back')} onPress={() => router.back()} />}
      />
    );
  }

  const mine = !!user && event.host.id === user.id;
  const live = event.status === 'published';

  const rsvp = () =>
    requireLogin(async () => {
      setBusy(true);
      try {
        setEvent(await eventsApi.rsvp(event.id));
      } catch (e) {
        notify(t('common.error'), eventErrorMessage(t, e));
        load();
      } finally {
        setBusy(false);
      }
    });

  const unrsvp = async () => {
    setBusy(true);
    try {
      await eventsApi.unrsvp(event.id);
      await load();
    } catch (e) {
      notify(t('common.error'), eventErrorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  const openMaps = async () => {
    const url = mapsUrl(event.location, event.address);
    try {
      await Linking.openURL(url);
    } catch {
      notify(t('yardSale.address'), event.address ?? '');
    }
  };

  const share = async () => {
    const url = Linking.createURL(`/yard-sale/${event.id}`);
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
        <LiveBadge openNow={event.open_now} sessionNow={event.session_now} />
      </View>
      <Label variant="title">{event.title}</Label>

      {event.status === 'cancelled' ? (
        <Notice tone="warning">
          <Label style={styles.bold}>{t('yardSale.cancelledTitle')}</Label>
          {event.cancel_reason ? <Label>{event.cancel_reason}</Label> : null}
        </Notice>
      ) : null}
      {event.status === 'ended' ? (
        <Notice tone="info">
          <Label>{t('yardSale.endedBody')}</Label>
        </Notice>
      ) : null}

      <ScheduleLines schedule={event.schedule} />

      <Label variant="label">{t('yardSale.host')}</Label>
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

      {event.address ? (
        <Notice tone="success">
          <Label variant="label">{t('yardSale.address')}</Label>
          <Label style={styles.bold}>{event.address}</Label>
          {event.address_visible ? (
            <Label variant="muted" style={styles.small}>
              {t(`yardSale.addressWhy.${event.address_visible}`)}
            </Label>
          ) : null}
          <Button variant="secondary" title={t('order.openMaps')} onPress={openMaps} />
        </Notice>
      ) : null}

      <Label variant="label">{t('item.area')}</Label>
      <AreaMap lat={event.location_public.lat} lng={event.location_public.lng} radiusM={event.area_radius_m} />
      <Label variant="muted">
        {event.address
          ? t('yardSale.areaHintKnown', { sector: event.sector, district: event.district })
          : t('yardSale.areaHint', { sector: event.sector, district: event.district })}
      </Label>

      {event.description ? <Label style={styles.description}>{event.description}</Label> : null}

      {!mine ? <Button variant="link" title={t('yardSale.report')} onPress={report} /> : null}

      <Label variant="subtitle">{t('yardSale.itemsAtSale', { count: event.item_count })}</Label>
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
        emptyBody={t('yardSale.noItemsHint')}
      />
      <View style={styles.footer}>
        {mine ? (
          <Button
            title={t('yardSale.manage')}
            onPress={() => router.push({ pathname: '/my-yard-sales/[id]', params: { id: event.id } })}
          />
        ) : event.rsvped ? (
          <>
            <View style={styles.going}>
              <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
              <Label style={styles.bold}>{t('yardSale.youreGoing')}</Label>
            </View>
            <Button variant="secondary" title={t('yardSale.unrsvp')} onPress={unrsvp} loading={busy} />
          </>
        ) : live ? (
          <>
            <Button title={t('yardSale.rsvp')} onPress={rsvp} loading={busy} />
            <Label variant="muted" style={styles.center}>
              {reminderHours != null
                ? t('yardSale.rsvpHintHours', { when: t('time.hours', { count: reminderHours }) })
                : t('yardSale.rsvpHint')}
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
