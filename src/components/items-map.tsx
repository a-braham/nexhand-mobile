/**
 * Map tab (native, `Mobile · Map · Default`): items in the visible region (`_geoBoundingBox`), clustered with
 * supercluster, or the Events layer (yard sales, pop-ups, markets; "Open now"). Item pins are the jittered
 * public points; yard sales show an approximate circle, never a pin. The bottom panel is the list alternative
 * (DESIGN-BRIEF §7): everything in view, as rows.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/common';
import { EventBadge } from '@/components/event-bits';
import { SearchField } from '@/components/search-header';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { eventPath } from '@/lib/bookings';
import { buildIndex, clustersFor, type Region, regionToBox, zoomToDelta } from '@/lib/clusters';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatSession } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { currentPosition, KIGALI_REGION, LocationDeniedError } from '@/lib/location';
import { type EventDocument, type ItemDocument, searchEventsInBox, searchItemsInBox } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

type Layer = 'items' | 'events';

function shortPrice(rwf: number): string {
  if (rwf >= 1_000_000) return `${(rwf / 1_000_000).toFixed(rwf % 1_000_000 ? 1 : 0)}M`;
  if (rwf >= 1000) return `${Math.round(rwf / 1000)}k`;
  return String(rwf);
}

export function ItemsMap() {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { q, filters } = useBrowse();
  const map = useRef<MapView>(null);
  const [layer, setLayer] = useState<Layer>('items');
  const [openNow, setOpenNow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [region, setRegion] = useState<Region>(KIGALI_REGION);
  const [items, setItems] = useState<ItemDocument[]>([]);
  const [events, setEvents] = useState<EventDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(
    async (r: Region) => {
      const gen = ++generation.current;
      setLoading(true);
      try {
        const box = regionToBox(r);
        const [itemHits, eventHits] = await Promise.all([
          searchItemsInBox(box, q, filters),
          searchEventsInBox(box, openNow).catch(() => [] as EventDocument[]),
        ]);
        if (gen === generation.current) {
          setItems(itemHits);
          setEvents(eventHits);
          setError(null);
        }
      } catch (e) {
        if (gen === generation.current) setError(errorMessage(t, e));
      } finally {
        if (gen === generation.current) setLoading(false);
      }
    },
    [q, filters, openNow, t]
  );

  // Reload when the search or filters change, and (debounced) when the map moves.
  useEffect(() => {
    const timer = setTimeout(() => load(region), 300);
    return () => clearTimeout(timer);
  }, [load, region]);

  const index = useMemo(() => buildIndex(items), [items]);
  const points = useMemo(() => clustersFor(index, region), [index, region]);

  const zoomTo = (lat: number, lng: number, delta: number) =>
    map.current?.animateToRegion({ latitude: lat, longitude: lng, latitudeDelta: delta, longitudeDelta: delta }, 300);

  const locate = async () => {
    try {
      const here = await currentPosition();
      zoomTo(here.lat, here.lng, 0.03);
    } catch (e) {
      notify(e instanceof LocationDeniedError ? t('location.denied') : errorMessage(t, e));
    }
  };

  const summary = t('map.summary', {
    items: t('map.itemsCount', { count: items.length }),
    events: t('map.eventsCount', { count: events.length }),
  });

  return (
    <View style={styles.fill}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={KIGALI_REGION}
        onRegionChangeComplete={setRegion}
        showsUserLocation
        showsPointsOfInterests={false}
        toolbarEnabled={false}>
        {layer === 'items'
          ? points.map((point) =>
              point.kind === 'cluster' ? (
                <Marker
                  key={point.key}
                  coordinate={{ latitude: point.lat, longitude: point.lng }}
                  tracksViewChanges={false}
                  accessibilityLabel={t('map.cluster', { count: point.count })}
                  onPress={() =>
                    zoomTo(
                      point.lat,
                      point.lng,
                      zoomToDelta(Math.min(index.getClusterExpansionZoom(point.clusterId), 17))
                    )
                  }>
                  <View style={styles.cluster}>
                    <Label style={styles.clusterText}>{point.count}</Label>
                  </View>
                </Marker>
              ) : (
                <Marker
                  key={point.key}
                  coordinate={{ latitude: point.lat, longitude: point.lng }}
                  tracksViewChanges={false}
                  accessibilityLabel={point.item.title}
                  onPress={() => router.push({ pathname: '/item/[id]', params: { id: point.item.id } })}>
                  <View style={styles.pin}>
                    <Label style={styles.pinText}>{shortPrice(point.item.price)}</Label>
                  </View>
                </Marker>
              )
            )
          : events.map((event) => (
              <EventPin
                key={event.id}
                event={event}
                onPress={() => router.push({ pathname: eventPath(event.type), params: { id: event.id } })}
              />
            ))}
      </MapView>

      <View style={[styles.topOverlay, { paddingTop: insets.top + Spacing.sm }]} pointerEvents="box-none">
        <SearchField placeholder={t('map.searchArea')} floating />
        <View style={styles.chips} pointerEvents="box-none">
          <Chip label={t('map.items')} selected={layer === 'items'} onPress={() => setLayer('items')} />
          <Chip label={t('map.events')} selected={layer === 'events'} onPress={() => setLayer('events')} />
          {layer === 'events' ? (
            <Chip
              icon="ellipse"
              label={t('happening.openNow')}
              selected={openNow}
              onPress={() => setOpenNow((v) => !v)}
            />
          ) : null}
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('map.locate')}
        onPress={locate}
        style={({ pressed }) => [styles.locate, expanded && styles.hidden, pressed && styles.pressed]}>
        <Ionicons name="locate" size={22} color={colors.primary} />
      </Pressable>

      <View style={[styles.panel, expanded ? styles.panelExpanded : styles.panelCollapsed]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? t('map.showMap') : t('map.showList')}
          onPress={() => setExpanded((v) => !v)}
          style={styles.panelHead}>
          <View style={styles.grabber} />
          <View style={styles.panelTitleRow}>
            {loading ? <ActivityIndicator color={colors.primary} /> : null}
            <Label style={styles.panelTitle} numberOfLines={2}>
              {error ?? summary}
            </Label>
            <Label style={styles.panelToggle}>{expanded ? t('map.showMap') : t('map.showList')}</Label>
          </View>
        </Pressable>
        {layer === 'items' ? (
          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            contentContainerStyle={styles.panelList}
            renderItem={({ item }) => <ItemRow item={item} />}
          />
        ) : (
          <FlatList
            data={events}
            keyExtractor={(e) => e.id}
            contentContainerStyle={styles.panelList}
            renderItem={({ item }) => <EventRowCompact event={item} />}
          />
        )}
      </View>
    </View>
  );
}

function EventPin({ event, onPress }: { event: EventDocument; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const center = { latitude: event._geo.lat, longitude: event._geo.lng };
  return (
    <>
      {event.radius_m > 0 ? (
        <Circle
          center={center}
          radius={event.radius_m}
          strokeColor={colors.accent}
          fillColor={`${colors.accent}40`}
          strokeWidth={2}
          lineDashPattern={[8, 6]}
        />
      ) : null}
      <Marker coordinate={center} tracksViewChanges={false} accessibilityLabel={event.title} onPress={onPress}>
        <View style={styles.eventPin}>
          <EventBadge event={event} withDay={!event.open_now} suffix={event.open_now ? t('map.openNow') : undefined} />
        </View>
      </Marker>
    </>
  );
}

function ItemRow({ item }: { item: ItemDocument }) {
  const styles = useStyles();
  const colors = useColors();
  const photo = item.photos?.[0]?.url;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {photo ? (
        <Image source={{ uri: photo }} style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={[styles.thumb, styles.noThumb]}>
          <Ionicons name="image-outline" size={22} color={colors.inkMuted} />
        </View>
      )}
      <View style={styles.rowText}>
        <Label style={styles.rowPrice}>{formatRwf(item.price_rwf)}</Label>
        <Label variant="small" numberOfLines={2}>
          {[item.title, item.sector].filter(Boolean).join(' · ')}
        </Label>
      </View>
    </Pressable>
  );
}

function EventRowCompact({ event }: { event: EventDocument }) {
  const styles = useStyles();
  const { t } = useI18n();
  const next = event.next_day ?? event.schedule[0] ?? { starts_at: event.starts_at, ends_at: event.ends_at };
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: eventPath(event.type), params: { id: event.id } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowText}>
        <EventBadge event={event} withDay={false} />
        <Label style={styles.rowPrice} numberOfLines={2}>
          {event.title}
        </Label>
        <Label variant="small" numberOfLines={2}>
          {formatSession(t, next)} · {event.sector}
        </Label>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  hidden: { opacity: 0 },
  topOverlay: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: Spacing.md, gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  cluster: {
    minWidth: 40,
    height: 40,
    borderRadius: 20,
    paddingHorizontal: Spacing.xs,
    backgroundColor: c.primary,
    borderWidth: 3,
    borderColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterText: { color: c.onPrimary, fontWeight: '800', fontSize: 14 },
  pin: {
    backgroundColor: c.surface,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    shadowColor: c.ink,
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  pinText: { fontSize: 13, fontWeight: '800', color: c.ink },
  eventPin: { maxWidth: 220 },
  locate: {
    position: 'absolute',
    right: Spacing.md,
    bottom: '40%',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.ink,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    shadowColor: c.ink,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  panelCollapsed: { height: '34%' },
  panelExpanded: { height: '85%' },
  panelHead: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: Spacing.sm, gap: Spacing.sm },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: Radius.pill, backgroundColor: c.border },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  panelTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: c.inkMuted },
  panelToggle: { color: c.primary, fontWeight: '700', fontSize: 14 },
  panelList: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg, gap: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: c.canvas,
  },
  thumb: { width: 64, height: 64, borderRadius: Radius.md, backgroundColor: c.muted },
  noThumb: { alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 4 },
  rowPrice: { fontSize: 16, fontWeight: '800' },
}));
