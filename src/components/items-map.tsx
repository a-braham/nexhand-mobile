/**
 * Map tab (native): items in the visible region (`_geoBoundingBox`), clustered
 * with supercluster. Pins are the jittered public points (approximate area).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { buildIndex, clustersFor, type Region, regionToBox, zoomToDelta } from '@/lib/clusters';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { currentPosition, KIGALI_REGION, LocationDeniedError } from '@/lib/location';
import { type ItemDocument, searchItemsInBox } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

function shortPrice(rwf: number): string {
  if (rwf >= 1_000_000) return `${(rwf / 1_000_000).toFixed(rwf % 1_000_000 ? 1 : 0)}M`;
  if (rwf >= 1000) return `${Math.round(rwf / 1000)}k`;
  return String(rwf);
}

export function ItemsMap() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const { q, filters } = useBrowse();
  const map = useRef<MapView>(null);
  const [region, setRegion] = useState<Region>(KIGALI_REGION);
  const [items, setItems] = useState<ItemDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(
    async (r: Region) => {
      const gen = ++generation.current;
      setLoading(true);
      try {
        const hits = await searchItemsInBox(regionToBox(r), q, filters);
        if (gen === generation.current) {
          setItems(hits);
          setError(null);
        }
      } catch (e) {
        if (gen === generation.current) setError(errorMessage(t, e));
      } finally {
        if (gen === generation.current) setLoading(false);
      }
    },
    [q, filters, t]
  );

  // Reload when the search or filters change, and (debounced) when the map moves.
  useEffect(() => {
    const timer = setTimeout(() => load(region), 300);
    return () => clearTimeout(timer);
  }, [load, region]);

  const index = useMemo(() => buildIndex(items), [items]);
  const points = useMemo(() => clustersFor(index, region), [index, region]);

  const zoomTo = (lat: number, lng: number, delta: number) =>
    map.current?.animateToRegion(
      { latitude: lat, longitude: lng, latitudeDelta: delta, longitudeDelta: delta },
      300
    );

  const locate = async () => {
    try {
      const here = await currentPosition();
      zoomTo(here.lat, here.lng, 0.03);
    } catch (e) {
      notify(e instanceof LocationDeniedError ? t('location.denied') : errorMessage(t, e));
    }
  };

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
        {points.map((point) =>
          point.kind === 'cluster' ? (
            <Marker
              key={point.key}
              coordinate={{ latitude: point.lat, longitude: point.lng }}
              tracksViewChanges={false}
              onPress={() =>
                zoomTo(point.lat, point.lng, zoomToDelta(Math.min(index.getClusterExpansionZoom(point.clusterId), 17)))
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
        )}
      </MapView>
      <View style={styles.status} pointerEvents="none">
        {loading ? <ActivityIndicator color={colors.primary} /> : null}
        {!loading && error ? <Label variant="error">{error}</Label> : null}
        {!loading && !error ? (
          <Label variant="muted" style={styles.statusText}>
            {t('map.count', { count: items.length })}
          </Label>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('map.locate')}
        onPress={locate}
        style={({ pressed }) => [styles.locate, pressed && styles.pressed]}>
        <Ionicons name="locate" size={22} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  cluster: {
    minWidth: 36,
    height: 36,
    borderRadius: 18,
    paddingHorizontal: Spacing.xs,
    backgroundColor: c.primary,
    borderWidth: 3,
    borderColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterText: { color: c.onPrimary, fontWeight: '700', fontSize: 13 },
  pin: {
    backgroundColor: c.surface,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: c.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
  },
  pinText: { fontSize: 12, fontWeight: '700', color: c.primaryStrong },
  status: {
    position: 'absolute',
    top: Spacing.sm,
    alignSelf: 'center',
    backgroundColor: c.surface,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  statusText: { fontSize: 13 },
  locate: {
    position: 'absolute',
    right: Spacing.md,
    bottom: Spacing.lg,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
}));
