/**
 * Map tab on web: react-native-maps has no web support, so show the same
 * filtered items as a list. Native: items-map.tsx.
 */
import { StyleSheet, View } from 'react-native';

import { Notice } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { useI18n } from '@/lib/i18n';

export function ItemsMap() {
  const { t } = useI18n();
  const { q, filters, resetFilters } = useBrowse();
  return (
    <View style={styles.fill}>
      <ItemFeed
        q={q}
        filters={filters}
        onClearFilters={resetFilters}
        header={
          <Notice tone="info">
            <Label>{t('map.webFallback')}</Label>
          </Notice>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: Spacing.sm },
});
