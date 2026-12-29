import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { Chip, ChipRow, EmptyView, ErrorView } from '@/components/common';
import { EventCard } from '@/components/event-bits';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { currentPosition, LocationDeniedError } from '@/lib/location';
import { type EventDocument, type NearMe, searchEvents } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

const PAGE = 20;
const NEARBY_RADIUS_M = 5000;

type Kind = 'yard_sale' | 'pop_up' | 'market';

const KINDS: Kind[] = ['yard_sale', 'pop_up', 'market'];
const KIND_ICON = { yard_sale: 'home-outline', pop_up: 'grid-outline', market: 'storefront-outline' } as const;

/**
 * Yard sales, pop-ups and markets (Meilisearch `events`): published ones that haven't ended, soonest
 * first. `?type=pop_up` / `?type=market` starts on that kind. Filters: kind, open now (yard sales only), and near me
 * (`_geoRadius`; reuses the browse location when it's set).
 */
export default function YardSalesScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ type?: string }>();
  const { filters } = useBrowse();
  const [kind, setKind] = useState<Kind>(
    params.type === 'pop_up' || params.type === 'market' ? params.type : 'yard_sale'
  );
  const [openNowChoice, setOpenNow] = useState(false);
  // "Open now" is a yard sale switch; pop-ups don't use it (API-M4.md §3).
  const openNow = kind === 'yard_sale' && openNowChoice;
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

  const kindTitle = (k: Kind) =>
    k === 'market' ? t('markets.title') : k === 'pop_up' ? t('popUps.title') : t('yardSales.title');

  const header = (
    <View style={styles.header}>
      <Stack.Screen options={{ title: kindTitle(kind) }} />
      <ChipRow>
        {KINDS.map((k) => (
          <Chip
            key={k}
            icon={KIND_ICON[k]}
            label={kindTitle(k)}
            selected={kind === k}
            onPress={() => {
              if (k === kind) return;
              setKind(k);
              setEvents(null);
            }}
          />
        ))}
      </ChipRow>
      <Label variant="muted">
        {kind === 'market' ? t('markets.intro') : kind === 'pop_up' ? t('popUps.intro') : t('yardSales.intro')}
      </Label>
      <ChipRow>
        {kind === 'yard_sale' ? (
          <Chip
            icon="radio-button-on-outline"
            label={t('yardSale.openNow')}
            selected={openNow}
            onPress={() => setOpenNow((v) => !v)}
          />
        ) : null}
        <Chip
          icon="navigate-outline"
          label={locating ? t('location.locating') : t('yardSales.nearMe', { km: NEARBY_RADIUS_M / 1000 })}
          selected={!!nearMe}
          onPress={toggleNearMe}
        />
      </ChipRow>
      {error && events ? <Label variant="error">{error}</Label> : null}
    </View>
  );

  if (error && !events) {
    return (
      <View style={styles.fill}>
        <View style={styles.pad}>{header}</View>
        <ErrorView message={error} onRetry={loadFirst} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.fill}
      data={events ?? []}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={header}
      renderItem={({ item }) => <EventCard event={item} />}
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
            icon="storefront-outline"
            title={kind === 'market' ? t('markets.empty') : kind === 'pop_up' ? t('popUps.empty') : t('yardSales.empty')}
            body={
              kind === 'market' ? t('markets.emptyHint') : kind === 'pop_up' ? t('popUps.emptyHint') : t('yardSales.emptyHint')
            }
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
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  pad: { padding: Spacing.md },
  header: { gap: Spacing.sm },
  list: { padding: Spacing.md, gap: Spacing.md, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
}));
