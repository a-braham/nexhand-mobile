/**
 * Web fallback (react-native-maps has no web support): no map, just a link to
 * the approximate area on OpenStreetMap. Native: area-map.tsx.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { Pressable, StyleSheet } from 'react-native';

import { Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';

export const AREA_RADIUS_M = 400;

export function AreaMap({ lat, lng }: { lat: number; lng: number; radiusM?: number }) {
  const { t } = useI18n();
  const url = `https://www.openstreetmap.org/?mlat=${lat.toFixed(3)}&mlon=${lng.toFixed(3)}#map=15/${lat.toFixed(3)}/${lng.toFixed(3)}`;
  return (
    <Pressable style={styles.box} onPress={() => Linking.openURL(url)} accessibilityRole="link">
      <Ionicons name="map-outline" size={22} color={Colors.brand} />
      <Label style={styles.text}>{t('item.openArea')}</Label>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
  },
  text: { color: Colors.brand, fontWeight: '600' },
});
