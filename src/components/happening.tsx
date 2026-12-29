/**
 * Happening (`Mobile · Happening · Default`): yard sales, pop-ups and markets from the Meilisearch `events`
 * index, in one list. Filters: kind (All · Yard sales · Pop-ups · Markets), open now (yard sales switch it on)
 * and within 5 km. Used by the Happening screen (`/yard-sales`) and Discover's "Happening" segment.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, Switch, View } from 'react-native';

import { Badge, Chip, EmptyView, Skeleton } from '@/components/common';
import { EventBadge } from '@/components/event-bits';
import { FeedError } from '@/components/item-feed';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { eventPath } from '@/lib/bookings';
import { errorMessage } from '@/lib/errors';
import { formatSession } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { currentPosition, LocationDeniedError } from '@/lib/location';
import { formatRecurrence } from '@/lib/markets';
import {
  distanceKm,
  type EventDocument,
  type EventType,
  formatKm,
  type NearMe,
  searchEvents,
} from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

const PAGE = 20;
const NEARBY_RADIUS_M = 5000;

export type HappeningKind = EventType | 'all';
const KINDS: HappeningKind[] = ['all', 'yard_sale', 'pop_up', 'market'];

export function HappeningList({
  initialKind = 'all',
  initialOpenNow = false,
  header,
  onKindChange,
}: {
  initialKind?: HappeningKind;
  initialOpenNow?: boolean;
  /** Rendered above the filters, scrolling with the list (Discover's search header). */
  header?: ReactElement;
  onKindChange?: (kind: HappeningKind) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const { filters } = useBrowse();
  const [kind, setKind] = useState<HappeningKind>(initialKind);
  const [openNowChoice, setOpenNow] = useState(initialOpenNow);
  // "Open now" is a yard sale switch (pop-ups and markets don't use it, API-M4.md §3).
  const openNowAvailable = kind === 'all' || kind === 'yard_sale';
  const openNow = openNowAvailable && openNowChoice;
  const [nearMe, setNearMe] = useState<NearMe | null>(
    filters.nearMe ? { ...filters.nearMe, radiusM: Math.max(filters.nearMe.radiusM, NEARBY_RADIUS_M) } : null
  );
  const [locating, setLocating] = useState(false);
  const [events, setEvents] = useState<EventDocument[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    const gen = ++generation.current;
    try {
      const page = await searchEvents({ type: kind, openNow, nearMe, limit: PAGE });
      if (gen !== generation.current) return;
      setEvents(page.hits);
      setTotal(page.total);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(errorMessage(t, e));
    }
  }, [kind, openNow, nearMe, t]);

  useEffect(() => {
    const timer = setTimeout(loadFirst, 0);
    return () => clearTimeout(timer);
  }, [loadFirst]);

  const loadMore = async () => {
    if (!events || loadingMore || events.length >= total) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await searchEvents({ type: kind, openNow, nearMe, offset: events.length, limit: PAGE });
      if (gen !== generation.current) return;
      setEvents((current) => {
        const seen = new Set((current ?? []).map((e) => e.id));
        return [...(current ?? []), ...page.hits.filter((e) => !seen.has(e.id))];
      });
      setTotal(page.total);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleNearMe = async () => {
    if (nearMe) {
      setNearMe(null);
      return;
    }
    setLocating(true);
    setError(null);
    try {
      setNearMe({ ...(await currentPosition()), radiusM: NEARBY_RADIUS_M });
    } catch (e) {
      setError(e instanceof LocationDeniedError ? t('location.denied') : errorMessage(t, e));
    } finally {
      setLocating(false);
    }
  };

  const kindLabel = (k: HappeningKind) =>
    k === 'all'
      ? t('happening.all')
      : k === 'market'
        ? t('markets.title')
        : k === 'pop_up'
          ? t('popUps.title')
          : t('yardSales.title');

  const controls = (
    <View style={styles.controls}>
      {header}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={styles.chipScroll}>
        {KINDS.map((k) => (
          <Chip
            key={k}
            label={kindLabel(k)}
            selected={kind === k}
            onPress={() => {
              if (k === kind) return;
              setKind(k);
              setEvents(null);
              onKindChange?.(k);
            }}
          />
        ))}
        <Chip
          icon="navigate-outline"
          label={locating ? t('location.locating') : t('yardSales.nearMe', { km: NEARBY_RADIUS_M / 1000 })}
          selected={!!nearMe}
          onPress={toggleNearMe}
        />
      </ScrollView>
      <View style={styles.summary}>
        <Label variant="muted" style={styles.summaryText}>
          {events ? t('happening.count', { count: total }) : ' '}
        </Label>
        {openNowAvailable ? (
          <View style={styles.switchRow}>
            <Label variant="small" style={styles.switchLabel}>
              {t('happening.openNow')}
            </Label>
            <Switch
              value={openNowChoice}
              onValueChange={setOpenNow}
              trackColor={{ true: colors.primary, false: colors.muted }}
              thumbColor={colors.surface}
              accessibilityLabel={t('happening.openNow')}
            />
          </View>
        ) : null}
      </View>
      {error && events ? <Label variant="error">{error}</Label> : null}
    </View>
  );

  if (error && !events) {
    return (
      <ScrollView style={styles.fill} contentContainerStyle={styles.list}>
        {controls}
        <FeedError onRetry={loadFirst} />
      </ScrollView>
    );
  }

  return (
    <FlatList
      style={styles.fill}
      data={events ?? []}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={controls}
      renderItem={({ item }) => <HappeningCard event={item} nearMe={nearMe ?? filters.nearMe ?? null} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.primary}
          onRefresh={async () => {
            setRefreshing(true);
            await loadFirst();
            setRefreshing(false);
          }}
        />
      }
      ListEmptyComponent={
        events ? (
          <EmptyView
            icon="calendar-outline"
            title={
              kind === 'market'
                ? t('markets.empty')
                : kind === 'pop_up'
                  ? t('popUps.empty')
                  : kind === 'yard_sale'
                    ? t('yardSales.empty')
                    : t('happening.empty')
            }
            body={t('happening.emptyHint')}
            action={
              openNow || nearMe ? (
                <Button
                  variant="link"
                  title={t('filters.clear')}
                  onPress={() => {
                    setOpenNow(false);
                    setNearMe(null);
                  }}
                />
              ) : undefined
            }
          />
        ) : (
          <View style={styles.skeletons}>
            {[0, 1].map((i) => (
              <View key={i} style={styles.card}>
                <Skeleton style={styles.skeletonCover} />
                <View style={styles.cardBody}>
                  <Skeleton style={styles.skeletonTitle} />
                  <Skeleton style={styles.skeletonLine} />
                </View>
              </View>
            ))}
          </View>
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
    />
  );
}

/** One Happening card: cover with the event badge (and "Open now"), title, when · where, and the next step. */
export function HappeningCard({ event, nearMe }: { event: EventDocument; nearMe?: NearMe | null }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, locale } = useI18n();
  const cover = event.cover?.url ?? event.preview_photos[0];
  const market = event.type === 'market';
  const popUp = event.type === 'pop_up';
  const next = event.next_day ?? event.schedule[0] ?? { starts_at: event.starts_at, ends_at: event.ends_at };
  const km = nearMe ? distanceKm(nearMe, event._geo) : null;
  const where = [event.sector, popUp || market ? event.venue?.name : null, km != null ? formatKm(km, locale) : null]
    .filter(Boolean)
    .join(' · ');
  const when = market && event.recurrence ? formatRecurrence(t, event.recurrence) : formatSession(t, next);
  const count =
    market && event.vendor_count
      ? t('market.vendorCount', { count: event.vendor_count })
      : t('yardSale.itemCount', { count: event.item_count });
  const cta =
    event.type === 'yard_sale'
      ? t('happening.rsvp')
      : event.tables
        ? event.tables.available > 0
          ? t(market ? 'market.stallsLeft' : 'popUp.tablesLeft', { count: event.tables.available })
          : t(market ? 'market.full' : 'popUp.soldOut')
        : t('happening.details');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${when}, ${where}`}
      onPress={() => router.push({ pathname: eventPath(event.type), params: { id: event.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.cover, styles.noCover]}>
            <Ionicons name="calendar-outline" size={36} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.coverBadges}>
          <EventBadge event={event} withDay={false} />
          {event.open_now ? <Badge label={t('yardSale.openNow')} tone="success" /> : null}
        </View>
      </View>
      <View style={styles.cardBody}>
        <Label style={styles.title} numberOfLines={2}>
          {event.title}
        </Label>
        <Label variant="small" numberOfLines={2}>
          {[when, where].filter(Boolean).join(' · ')}
        </Label>
        <View style={styles.footer}>
          <Label style={styles.count}>{count}</Label>
          <Label style={styles.cta} numberOfLines={1}>
            {cta}
          </Label>
        </View>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { padding: Spacing.md, gap: Spacing.md, flexGrow: 1 },
  controls: { gap: Spacing.sm },
  chipScroll: { marginHorizontal: -Spacing.md },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.md },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, flexWrap: 'wrap' },
  summaryText: { flexShrink: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  switchLabel: { fontWeight: '600' },
  loading: { marginVertical: Spacing.lg },
  pressed: { opacity: 0.8 },
  card: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
  },
  cover: { width: '100%', aspectRatio: 16 / 9, backgroundColor: c.muted },
  noCover: { alignItems: 'center', justifyContent: 'center' },
  coverBadges: {
    position: 'absolute',
    top: Spacing.sm + 4,
    left: Spacing.sm + 4,
    right: Spacing.sm + 4,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  cardBody: { padding: Spacing.md, gap: 4 },
  title: { fontSize: 18, fontWeight: '800' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm, marginTop: 4 },
  count: { color: c.primary, fontWeight: '700', fontSize: 15 },
  cta: { fontWeight: '700', fontSize: 15, flexShrink: 1, textAlign: 'right' },
  skeletons: { gap: Spacing.md },
  skeletonCover: { width: '100%', aspectRatio: 16 / 9, borderRadius: 0 },
  skeletonTitle: { height: 18, width: '70%' },
  skeletonLine: { height: 12, width: '50%' },
}));
