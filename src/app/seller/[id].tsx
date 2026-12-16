import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ItemFeed } from '@/components/item-feed';
import { Colors } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { EMPTY_FILTERS, quote } from '@/lib/search';

/** A seller's live items (Meilisearch `seller.id = "…"`). */
export default function SellerScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t } = useI18n();
  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title: name ? t('seller.itemsOf', { name }) : t('seller.items') }} />
      <ItemFeed
        filters={EMPTY_FILTERS}
        extraFilter={[`seller.id = ${quote(id)}`]}
        emptyTitle={t('seller.empty')}
        emptyBody=""
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Colors.background },
});
