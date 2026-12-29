import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip, RoundButton, Segmented } from '@/components/common';
import { HappeningList } from '@/components/happening';
import { ItemFeed } from '@/components/item-feed';
import { SearchField } from '@/components/search-header';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useBrowse } from '@/lib/browse';
import { useCart } from '@/lib/cart';
import { categoryName, topLevel, useCategories } from '@/lib/catalog';
import { useI18n } from '@/lib/i18n';
import { useRealtime } from '@/lib/realtime';
import { distanceKm, type EventDocument, formatKm, searchEvents } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

type Segment = 'items' | 'happening';

/**
 * Discover (`Mobile · Discover · Default`): location, cart and bell; search with filters; Items | Happening;
 * category chips; the "yard sales open now" banner; the item grid (Meilisearch, SPEC.md §4, §7.5).
 */
export default function DiscoverScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const { q, filters, resetFilters } = useBrowse();
  const [segment, setSegment] = useState<Segment>('items');

  const top = (
    <View style={styles.top}>
      <TopBar />
      <SearchField placeholder={t('discover.searchPlaceholder')} />
      <Segmented
        value={segment}
        onChange={setSegment}
        options={[
          { value: 'items', label: t('discover.items') },
          { value: 'happening', label: t('happening.title') },
        ]}
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {segment === 'items' ? (
        <ItemFeed
          q={q}
          filters={filters}
          header={
            <View style={styles.header}>
              {top}
              <CategoryChips />
              <OpenNowBanner />
            </View>
          }
          onClearFilters={resetFilters}
        />
      ) : (
        <HappeningList header={top} />
      )}
    </SafeAreaView>
  );
}

/** "Gisozi, Kigali ▾" (the sector filter; opens the filters sheet), then cart and bell with counts. */
function TopBar() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  const { user } = useAuth();
  const { filters } = useBrowse();
  const { count } = useCart();
  const { unreadNotifications } = useRealtime();
  const place = filters.sector
    ? t('discover.place', { sector: filters.sector })
    : filters.nearMe
      ? t('discover.nearMe')
      : t('discover.kigali');
  return (
    <View style={styles.topBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('discover.changeArea', { place })}
        onPress={() => router.push('/filters')}
        hitSlop={6}
        style={({ pressed }) => [styles.place, pressed && styles.pressed]}>
        <Ionicons name="location-outline" size={20} color={colors.primary} />
        <Label style={styles.placeText} numberOfLines={1}>
          {place}
        </Label>
        <Ionicons name="chevron-down" size={16} color={colors.inkMuted} />
      </Pressable>
      {user ? (
        <View style={styles.actions}>
          <RoundButton
            icon="bag-handle-outline"
            label={count > 0 ? t('cart.iconCount', { count }) : t('cart.title')}
            count={count}
            onPress={() => router.push('/cart')}
          />
          <RoundButton
            icon="notifications-outline"
            label={
              unreadNotifications > 0
                ? t('notifications.bellUnread', { count: unreadNotifications })
                : t('notifications.title')
            }
            count={unreadNotifications}
            onPress={() => router.push('/notifications')}
          />
        </View>
      ) : null}
    </View>
  );
}

function CategoryChips() {
  const styles = useStyles();
  const { t, locale } = useI18n();
  const categories = useCategories();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      style={styles.chipScroll}
      keyboardShouldPersistTaps="handled">
      <Chip label={t('happening.all')} selected />
      {topLevel(categories.data ?? []).map((category) => (
        <Chip
          key={category.id}
          label={categoryName(category, locale)}
          onPress={() => router.push({ pathname: '/category/[id]', params: { id: String(category.id) } })}
        />
      ))}
    </ScrollView>
  );
}

/**
 * "2 yard sales open now near you" (accent banner): yard sales whose host switched "Open now" on, from the
 * events index; near you when the browse location is set. Hidden when none are open.
 */
function OpenNowBanner() {
  const styles = useStyles();
  const colors = useColors();
  const { t, locale } = useI18n();
  const { filters } = useBrowse();
  const nearMe = filters.nearMe ?? null;
  const [state, setState] = useState<{ key: string; hits: EventDocument[]; total: number } | null>(null);
  const key = JSON.stringify(nearMe);

  useEffect(() => {
    let cancelled = false;
    searchEvents({ type: 'yard_sale', openNow: true, nearMe, limit: 2 }).then(
      (page) => {
        if (!cancelled) setState({ key, hits: page.hits, total: page.total });
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
    // `key` captures nearMe by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!state || state.key !== key || state.total === 0) return null;
  const places = state.hits
    .map((e) => (nearMe ? `${e.sector} ${formatKm(distanceKm(nearMe, e._geo), locale)}` : e.sector))
    .join(' · ');
  const title = nearMe
    ? t('discover.openNowNear', { count: state.total })
    : t('discover.openNow', { count: state.total });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${places}`}
      onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'yard_sale', openNow: '1' } })}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}>
      <Ionicons name="calendar-outline" size={26} color={colors.onAccent} />
      <View style={styles.bannerText}>
        <Label style={styles.bannerTitle}>{title}</Label>
        {places ? (
          <Label style={styles.bannerSub} numberOfLines={1}>
            {places}
          </Label>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.onAccent} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.canvas },
  header: { gap: Spacing.md, marginBottom: Spacing.xs },
  top: { gap: Spacing.md },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 },
  place: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  placeText: { fontSize: 18, fontWeight: '700', flexShrink: 1 },
  actions: { flexDirection: 'row', gap: Spacing.sm },
  pressed: { opacity: 0.7 },
  chipScroll: { marginHorizontal: -Spacing.md },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.md },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: c.accent,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  bannerText: { flex: 1, gap: 2 },
  bannerTitle: { fontSize: 16, fontWeight: '800', color: c.onAccent },
  bannerSub: { fontSize: 13, color: c.onAccent },
}));
