/**
 * Web fallback for the location pin (no react-native-maps on web): enter
 * coordinates by hand, or use "Use my location" in the form. Dev use only.
 * The form remounts it (key) when the location is set elsewhere.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Input, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import type { LatLng } from '@/lib/types';

export function LocationPicker({
  value,
  onChange,
}: {
  value: LatLng | null;
  onChange: (value: LatLng) => void;
}) {
  const { t } = useI18n();
  const [lat, setLat] = useState(value ? String(value.lat) : '');
  const [lng, setLng] = useState(value ? String(value.lng) : '');

  const commit = (nextLat: string, nextLng: string) => {
    const a = Number(nextLat);
    const b = Number(nextLng);
    if (nextLat && nextLng && Number.isFinite(a) && Number.isFinite(b)) onChange({ lat: a, lng: b });
  };

  return (
    <View style={styles.wrap}>
      <Label variant="muted">{t('sell.locationWebHint')}</Label>
      <View style={styles.row}>
        <Input
          style={styles.half}
          value={lat}
          placeholder="-1.9441"
          accessibilityLabel={t('sell.latitude')}
          onChangeText={(v) => {
            setLat(v);
            commit(v, lng);
          }}
        />
        <Input
          style={styles.half}
          value={lng}
          placeholder="30.0619"
          accessibilityLabel={t('sell.longitude')}
          onChangeText={(v) => {
            setLng(v);
            commit(lat, v);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  half: { flex: 1, minWidth: 0 },
});
