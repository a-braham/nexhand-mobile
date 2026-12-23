/**
 * Approximate area of an item or a yard sale: a ~400 m circle around the jittered public point.
 * Never a pin on an exact location (SPEC.md §5.1, §7.5).
 */
import { StyleSheet, View } from 'react-native';
import MapView, { Circle } from 'react-native-maps';

import { Colors, Radius } from '@/constants/theme';

export const AREA_RADIUS_M = 400;

export function AreaMap({ lat, lng, radiusM = AREA_RADIUS_M }: { lat: number; lng: number; radiusM?: number }) {
  return (
    <View style={styles.wrap}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.02, longitudeDelta: 0.02 }}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsPointsOfInterests={false}>
        <Circle
          center={{ latitude: lat, longitude: lng }}
          radius={radiusM}
          strokeColor={Colors.brand}
          fillColor="rgba(15, 118, 110, 0.18)"
          strokeWidth={2}
        />
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 180, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surface },
});
