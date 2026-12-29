/**
 * Yard sale pieces (M3): status badge, schedule lines, cards and rows, the item badge, the bundle prompt.
 * Pop-ups (M4) and markets (M5) share them: cards, rows and the badge open the page for their type.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { eventPath } from '@/lib/bookings';
import {
  dismissSuggestion,
  eventsApi,
  formatKigaliDay,
  formatKigaliTime,
  formatSession,
  isSuggestionDismissed,
  kigaliWeekday,
} from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatRecurrence } from '@/lib/markets';
import type { EventDocument } from '@/lib/search';
import type { EventStatus, SaleEvent, YardSaleSuggestion } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Tone = 'neutral' | 'brand' | 'warning' | 'danger' | 'info';

const EVENT_TONE: Record<EventStatus, Tone> = {
  draft: 'neutral',
  in_review: 'info',
  pending_payment: 'warning',
  published: 'brand',
  ended: 'neutral',
  cancelled: 'neutral',
  removed: 'danger',
};

export function EventStatusBadge({ status }: { status: EventStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`eventStatus.${status}`)} tone={EVENT_TONE[status] ?? 'neutral'} />;
}

/** "Open now" (the host switched it on) beats "Happening now" (a session is running). */
export function LiveBadge({ openNow, sessionNow }: { openNow: boolean; sessionNow?: boolean }) {
  const { t } = useI18n();
  if (openNow) return <Badge label={t('yardSale.openNow')} tone="brand" />;
  if (sessionNow) return <Badge label={t('yardSale.happeningNow')} tone="info" />;
  return null;
}

/** One line per session, in Kigali time. */
export function ScheduleLines({
  schedule,
  muted = false,
}: {
  schedule: { starts_at: string | number; ends_at: string | number }[];
  muted?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.schedule}>
      {schedule.map((session, index) => (
        <View key={`${session.starts_at}-${index}`} style={styles.scheduleRow}>
          <Ionicons name="calendar-outline" size={16} color={muted ? colors.inkMuted : colors.primary} />
          <Label variant={muted ? 'muted' : 'body'} style={styles.fill}>
            {formatSession(t, session)}
          </Label>
        </View>
      ))}
      <Label variant="muted" style={styles.small}>
        {t('yardSale.kigaliTime')}
      </Label>
    </View>
  );
}

const EVENT_ICON = { yard_sale: 'home-outline', pop_up: 'storefront-outline', market: 'basket-outline' } as const;

/**
 * The one event badge (DESIGN-BRIEF §7): "Yard sale · Sat", "Pop-up · Sat", "Market · Sun", in the accent
 * colour. Used on item cards (over the photo) and Happening cards.
 */
export function EventBadge({
  event,
  withDay = true,
  suffix,
}: {
  event: { starts_at: string | number; type?: string };
  withDay?: boolean;
  suffix?: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  const type = event.type === 'pop_up' || event.type === 'market' ? event.type : 'yard_sale';
  const name = t(`eventBadge.${type}`);
  const day = withDay ? kigaliWeekday(t, event.starts_at) : null;
  const label = [name, day, suffix].filter(Boolean).join(' · ');
  return (
    <View style={styles.accentBadge} accessibilityLabel={label}>
      <Ionicons name={EVENT_ICON[type]} size={13} color={colors.onAccent} />
      <Label style={styles.accentBadgeText} numberOfLines={1}>
        {label}
      </Label>
    </View>
  );
}

/** "At a yard sale · Sat" / "At <pop-up> · Sat", on the item page. Tapping it opens the event. */
export function YardSaleBadge({
  event,
  pressable = false,
  withTime = false,
}: {
  event: { id: string; starts_at: string | number; type?: string; title?: string };
  pressable?: boolean;
  /** "Sat 9:00" instead of "Sat" (item page). */
  withTime?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const weekday = kigaliWeekday(t, event.starts_at);
  const day = withTime ? `${weekday} ${formatKigaliTime(event.starts_at)}` : weekday;
  const label =
    event.type === 'market'
      ? t('market.itemBadge', { title: event.title ?? t('market.one') })
      : event.type === 'pop_up'
        ? t('popUp.itemBadge', { title: event.title ?? t('popUp.one'), day })
        : t('yardSale.itemBadge', { day });
  const type = event.type === 'pop_up' || event.type === 'market' ? event.type : 'yard_sale';
  const body = (
    <View style={styles.accentBadge}>
      <Ionicons name={EVENT_ICON[type]} size={13} color={colors.onAccent} />
      <Label style={styles.accentBadgeText} numberOfLines={2}>
        {label}
      </Label>
    </View>
  );
  if (!pressable) return body;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => router.push({ pathname: eventPath(event.type), params: { id: event.id } })}
      hitSlop={4}>
      {body}
    </Pressable>
  );
}

/** Discovery card for a yard sale or pop-up from Meilisearch. */
export function EventCard({ event }: { event: EventDocument }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const photos = event.cover?.url ? [event.cover.url] : event.preview_photos.slice(0, 1);
  const popUp = event.type === 'pop_up';
  const market = event.type === 'market';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={event.title}
      onPress={() => router.push({ pathname: eventPath(event.type), params: { id: event.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {photos[0] ? (
        <Image source={{ uri: photos[0] }} style={styles.cover} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.cover, styles.noCover]}>
          <Ionicons name="storefront-outline" size={32} color={colors.inkMuted} />
        </View>
      )}
      <View style={styles.cardBody}>
        <View style={styles.badges}>
          {popUp ? <Badge label={t('popUp.one')} tone="info" /> : null}
          {market ? <Badge label={t('market.one')} tone="info" /> : null}
          {market && event.vendor_count ? <Badge label={t('market.vendorCount', { count: event.vendor_count })} /> : null}
          {event.open_now ? <Badge label={t('yardSale.openNow')} tone="brand" /> : null}
          <Badge label={t('yardSale.itemCount', { count: event.item_count })} />
          {(popUp || market) && event.tables ? (
            <Badge
              label={
                event.tables.available > 0
                  ? t(market ? 'market.stallsLeft' : 'popUp.tablesLeft', { count: event.tables.available })
                  : t(market ? 'market.full' : 'popUp.soldOut')
              }
              tone={event.tables.available > 0 ? 'brand' : 'warning'}
            />
          ) : null}
        </View>
        <Label style={styles.cardTitle} numberOfLines={2}>
          {event.title}
        </Label>
        {(popUp || market) && event.venue ? (
          <Label numberOfLines={1} style={styles.bold}>
            {event.venue.name}
          </Label>
        ) : null}
        <Label variant="muted" numberOfLines={1}>
          {event.sector}, {event.district}
        </Label>
        {popUp && event.tables ? (
          <Label variant="muted" style={styles.small} numberOfLines={1}>
            {t('popUp.tablesFrom', { amount: formatRwf(event.tables.from_rwf) })}
          </Label>
        ) : null}
        {market && event.tables ? (
          <Label variant="muted" style={styles.small} numberOfLines={1}>
            {t('market.stallsFrom', { amount: formatRwf(event.tables.from_rwf) })}
          </Label>
        ) : null}
        {market && event.recurrence ? (
          <Label style={styles.small} numberOfLines={2}>
            {formatRecurrence(t, event.recurrence)}
          </Label>
        ) : null}
        {market ? (
          event.next_day ? (
            <Label style={[styles.small, styles.bold]} numberOfLines={1}>
              {t('market.nextDay', { day: formatSession(t, event.next_day) })}
            </Label>
          ) : null
        ) : (
          event.schedule.slice(0, 3).map((s, i) => (
            <Label key={i} style={styles.small} numberOfLines={1}>
              {formatSession(t, s)}
            </Label>
          ))
        )}
      </View>
    </Pressable>
  );
}

/** Row for an API event (My yard sales, My RSVPs). */
export function EventRow({ event, onPress }: { event: SaleEvent; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {event.cover_url ? (
        <Image source={{ uri: event.cover_url }} style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={[styles.thumb, styles.noCover]}>
          <Ionicons name="storefront-outline" size={22} color={colors.inkMuted} />
        </View>
      )}
      <View style={styles.fill}>
        <Label numberOfLines={1} style={styles.bold}>
          {event.title}
        </Label>
        <Label variant="muted" numberOfLines={1}>
          {formatKigaliDay(t, event.next_day?.starts_at ?? event.starts_at)} · {event.venue?.name ?? event.sector}
        </Label>
        <View style={styles.badges}>
          <EventStatusBadge status={event.status} />
          <LiveBadge openNow={event.open_now} sessionNow={event.session_now} />
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
    </Pressable>
  );
}

/**
 * Bundle prompt (SPEC §2): "Selling more? Turn these into a Weekend Yard Sale". Shown in the
 * selling area when `GET /v1/me/yard-sale-suggestion` says so and it wasn't dismissed here.
 */
export function YardSaleSuggestionCard() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const { user } = useAuth();
  const [suggestion, setSuggestion] = useState<YardSaleSuggestion | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const next = await eventsApi.suggestion();
        if (!next.suggest || (await isSuggestionDismissed(next.item_ids))) return;
        if (!cancelled) setSuggestion(next);
      } catch {
        // optional
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!suggestion) return null;

  const dismiss = () => {
    dismissSuggestion(suggestion.item_ids);
    setSuggestion(null);
  };

  return (
    <View style={styles.suggestion}>
      <View style={styles.suggestionHead}>
        <Ionicons name="storefront" size={20} color={colors.primaryStrong} />
        <Label style={[styles.bold, styles.fill]}>{t('yardSale.suggest.title')}</Label>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={dismiss} hitSlop={8}>
          <Ionicons name="close" size={20} color={colors.inkMuted} />
        </Pressable>
      </View>
      <Label>
        {suggestion.sector
          ? t('yardSale.suggest.bodySector', { count: suggestion.item_ids.length, sector: suggestion.sector })
          : t('yardSale.suggest.body', { count: suggestion.item_ids.length })}
      </Label>
      <Button
        title={t('yardSale.suggest.start')}
        onPress={() =>
          router.push({ pathname: '/my-yard-sales/new', params: { items: suggestion.item_ids.join(',') } })
        }
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  small: { fontSize: 13 },
  bold: { fontWeight: '600' },
  pressed: { opacity: 0.7 },
  schedule: { gap: Spacing.xs },
  scheduleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  accentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: c.accent,
    maxWidth: '100%',
  },
  accentBadgeText: { fontSize: 12, fontWeight: '700', color: c.onAccent, flexShrink: 1 },
  card: {
    backgroundColor: c.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: 'hidden',
  },
  cover: { width: '100%', aspectRatio: 2, backgroundColor: c.muted },
  noCover: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.muted },
  cardBody: { padding: Spacing.md, gap: 4 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm },
  suggestion: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: c.primarySoft,
  },
  suggestionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
}));
