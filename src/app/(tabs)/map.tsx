import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ItemsMap } from '@/components/items-map';
import { SearchHeader } from '@/components/search-header';
import { Colors } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';

/** Map tab: items in the visible region, same search and filters as Discover (SPEC.md §4). */
export default function MapScreen() {
  const { t } = useI18n();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <SearchHeader placeholder={t('discover.searchPlaceholder')} />
      <ItemsMap />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
});
