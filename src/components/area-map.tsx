/**
 * Approximate area of an item or a yard sale: a ~400 m circle around the jittered public point.
 * Never a pin on an exact location (SPEC.md §5.1, §7.5) — except a pop-up venue, which is public:
 * `radiusM` 0 draws a pin (API-M4.md §3).
 */
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

import { Radius } from '@/constants/theme';
import { makeStyles, useColors } from '@/lib/theme';

export const AREA_RADIUS_M = 400;

export function AreaMap({ lat, lng, radiusM = AREA_RADIUS_M }: { lat: number; lng: number; radiusM?: number }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.wrap}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: lat,
          longitude: lng,
          latitudeDelta: radiusM > 0 ? 0.02 : 0.008,
          longitudeDelta: radiusM > 0 ? 0.02 : 0.008,
        }}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsPointsOfInterests={false}>
        {radiusM > 0 ? (
          <Circle
            center={{ latitude: lat, longitude: lng }}
            radius={radiusM}
            strokeColor={colors.primary}
            fillColor="rgba(15, 118, 110, 0.18)"
            strokeWidth={2}
          />
        ) : (
          <Marker coordinate={{ latitude: lat, longitude: lng }} pinColor={colors.primary} />
        )}
      </MapView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { height: 180, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: c.muted },
}));
