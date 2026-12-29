/**
 * Web fallback (react-native-maps has no web support): no map, just a link to
 * the approximate area on OpenStreetMap. Native: area-map.tsx.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { Pressable } from 'react-native';

import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

export const AREA_RADIUS_M = 400;

export function AreaMap({ lat, lng, radiusM = AREA_RADIUS_M }: { lat: number; lng: number; radiusM?: number }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  // A pop-up venue (radius 0) is public: link to the exact point.
  const digits = radiusM > 0 ? 3 : 6;
  const url = `https://www.openstreetmap.org/?mlat=${lat.toFixed(digits)}&mlon=${lng.toFixed(digits)}#map=${radiusM > 0 ? 15 : 17}/${lat.toFixed(digits)}/${lng.toFixed(digits)}`;
  return (
    <Pressable style={styles.box} onPress={() => Linking.openURL(url)} accessibilityRole="link">
      <Ionicons name="map-outline" size={22} color={colors.primary} />
      <Label style={styles.text}>{t('item.openArea')}</Label>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
  },
  text: { color: c.primary, fontWeight: '600' },
}));
