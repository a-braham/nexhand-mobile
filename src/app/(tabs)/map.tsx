import { Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ItemsMap } from '@/components/items-map';
import { SearchHeader } from '@/components/search-header';
import { useI18n } from '@/lib/i18n';
import { makeStyles } from '@/lib/theme';

/**
 * Map tab (`Mobile · Map · Default`): items and events in the visible region, same search and filters as
 * Discover (SPEC.md §4). Native draws the map full-bleed with the search floating over it; web has no map and
 * shows the list.
 */
export default function MapScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  if (Platform.OS !== 'web') {
    return (
      <View style={styles.safe}>
        <ItemsMap />
      </View>
    );
  }
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <SearchHeader placeholder={t('discover.searchPlaceholder')} />
      <ItemsMap />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.canvas },
}));
