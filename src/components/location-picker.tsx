/**
 * Pick the item's exact location on a map (seller only; never shown publicly).
 * Tap the map or drag the pin. Web fallback: location-picker.web.tsx.
 */
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Colors, Radius } from '@/constants/theme';
import { KIGALI_REGION } from '@/lib/location';
import type { LatLng } from '@/lib/types';

export function LocationPicker({
  value,
  onChange,
}: {
  value: LatLng | null;
  onChange: (value: LatLng) => void;
}) {
  const region = value
    ? { latitude: value.lat, longitude: value.lng, latitudeDelta: 0.02, longitudeDelta: 0.02 }
    : KIGALI_REGION;
  return (
    <View style={styles.wrap}>
      <MapView
        key={value ? 'set' : 'unset'}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        onPress={(e) =>
          onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })
        }
        toolbarEnabled={false}>
        {value ? (
          <Marker
            draggable
            coordinate={{ latitude: value.lat, longitude: value.lng }}
            pinColor={Colors.brand}
            onDragEnd={(e) =>
              onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })
            }
          />
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 220, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surface },
});
