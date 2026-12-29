import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { Chip, EmptyView, ErrorView, type IconName } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { notificationsApi } from '@/lib/chat';
import { errorMessage } from '@/lib/errors';
import { formatStamp } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { notificationText, openNotification } from '@/lib/notification-links';
import { useRealtime, useRealtimeEvent } from '@/lib/realtime';
import type { AppNotification } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

function iconFor(kind: string): IconName {
  if (kind === 'message.new') return 'chatbubble-outline';
  if (kind.startsWith('offer.')) return 'pricetag-outline';
  if (kind.startsWith('review.')) return 'star-outline';
  if (kind.startsWith('payment.')) return 'card-outline';
  if (kind.startsWith('order.')) return 'receipt-outline';
  if (kind.startsWith('dispute.')) return 'alert-circle-outline';
  if (kind.startsWith('payout.')) return 'cash-outline';
  if (kind === 'event.settled') return 'cash-outline';
  if (kind.startsWith('event.')) return 'storefront-outline';
  if (kind.startsWith('booking.')) return 'grid-outline';
  if (kind.startsWith('organizer.')) return 'ribbon-outline';
  if (kind.startsWith('verification.')) return 'shield-checkmark-outline';
  if (kind.startsWith('storefront.')) return 'storefront';
  if (kind.startsWith('market.')) return 'calendar-outline';
  if (kind.startsWith('stall.')) return 'storefront-outline';
  return 'megaphone-outline';
}

type Filter = 'all' | 'orders' | 'offers' | 'events' | 'money';
const FILTERS: Filter[] = ['all', 'orders', 'offers', 'events', 'money'];

function filterOf(kind: string): Filter | null {
  if (kind.startsWith('order.') || kind.startsWith('dispute.') || kind.startsWith('review.')) return 'orders';
  if (kind.startsWith('offer.') || kind === 'message.new') return 'offers';
  if (kind.startsWith('payment.') || kind.startsWith('payout.') || kind === 'event.settled') return 'money';
  if (
    kind.startsWith('event.') ||
    kind.startsWith('market.') ||
    kind.startsWith('stall.') ||
    kind.startsWith('booking.')
  )
    return 'events';
  return null;
}

/** Soft disc colours per kind (status also has the icon and text, never colour alone). */
function toneFor(kind: string, c: ThemeColors): { bg: string; fg: string } {
  if (kind.startsWith('offer.') || kind.startsWith('market.') || kind.startsWith('review.'))
    return { bg: c.warningSoft, fg: c.warning };
  if (kind.endsWith('.rejected') || kind.endsWith('.cancelled') || kind.startsWith('stall.') || kind.startsWith('dispute.'))
    return { bg: c.dangerSoft, fg: c.danger };
  if (kind.startsWith('payment.') || kind.startsWith('listing.') || kind.startsWith('payout.'))
    return { bg: c.successSoft, fg: c.success };
  return { bg: c.primarySoft, fg: c.primaryStrong };
}

/** In-app notifications (`GET /v1/notifications`); tapping one marks it read and opens it. */
export default function NotificationsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const { refreshCounts } = useRealtime();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    try {
      const page = await notificationsApi.list({ limit: 30 });
      setItems(page.data);
      setUnread(page.unread);
      setCursor(page.next_cursor ?? null);
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if (event.type === 'notification.new') {
      setItems((list) =>
        list && !list.some((n) => n.id === event.notification.id) ? [event.notification, ...list] : list
      );
      setUnread((n) => n + 1);
    } else if (event.type === 'resync') {
      load();
    }
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await notificationsApi.list({ cursor, limit: 30 });
      setItems((list) => [...(list ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const markAll = async () => {
    const now = new Date().toISOString();
    setItems((list) => list?.map((n) => ({ ...n, read_at: n.read_at ?? now })) ?? list);
    setUnread(0);
    await notificationsApi.markRead().catch(() => undefined);
    refreshCounts();
  };

  const open = async (n: AppNotification) => {
    if (!n.read_at) {
      const now = new Date().toISOString();
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)) ?? list);
      setUnread((u) => Math.max(0, u - 1));
      notificationsApi.markRead([n.id]).then(refreshCounts, () => undefined);
    }
    openNotification(n.kind, n.payload);
  };

  if (error && !items) return <ErrorView message={error} onRetry={load} />;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            unread > 0 ? <Button variant="link" title={t('notifications.markAll')} onPress={markAll} /> : null,
        }}
      />
      <FlatList
        style={styles.fill}
        contentContainerStyle={styles.list}
        data={(items ?? []).filter((n) => filter === 'all' || filterOf(n.kind) === filter)}
        keyExtractor={(n) => n.id}
        ListHeaderComponent={
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => (
              <Chip key={f} label={t(`notifications.filter.${f}`)} selected={filter === f} onPress={() => setFilter(f)} />
            ))}
          </ScrollView>
        }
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
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          items ? (
            <EmptyView icon="notifications-off-outline" title={t('notifications.empty')} />
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
        renderItem={({ item: n }) => {
          const { title, body } = notificationText(t, n.kind, n.payload);
          const isUnread = !n.read_at;
          const tone = toneFor(n.kind, colors);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => open(n)}
              style={({ pressed }) => [styles.row, isUnread && styles.unread, pressed && styles.pressed]}>
              <View style={[styles.icon, { backgroundColor: tone.bg }]}>
                <Ionicons name={iconFor(n.kind)} size={22} color={tone.fg} />
              </View>
              <View style={styles.text}>
                <Label style={styles.bold}>{title}</Label>
                {body ? (
                  <Label variant="small" numberOfLines={2}>
                    {body}
                  </Label>
                ) : null}
              </View>
              <View style={styles.side}>
                <Label variant="small" style={styles.stamp}>
                  {formatStamp(n.created_at, locale)}
                </Label>
                {isUnread ? <View style={styles.dot} accessibilityLabel={t('notifications.unread')} /> : null}
              </View>
            </Pressable>
          );
        }}
      />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { padding: Spacing.md, gap: Spacing.sm + 2, flexGrow: 1 },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  loading: { marginTop: Spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  unread: { borderColor: c.primary, borderWidth: 1.5 },
  pressed: { opacity: 0.6 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  bold: { fontWeight: '700' },
  side: { alignItems: 'flex-end', gap: 6 },
  stamp: { fontSize: 12 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: c.primary },
}));
