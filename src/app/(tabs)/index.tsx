import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { SearchHeader } from '@/components/search-header';
import { Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { categoryName, topLevel, useCategories } from '@/lib/catalog';
import { useI18n } from '@/lib/i18n';
import { makeStyles } from '@/lib/theme';

/** Discover: search bar, category chips and the item feed (Meilisearch, SPEC.md §4, §7.5). */
export default function DiscoverScreen() {
  const styles = useStyles();
  const { t, locale } = useI18n();
  const { q, filters, resetFilters } = useBrowse();
  const categories = useCategories();

  const header = (
    <View style={styles.header}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled">
        <Chip icon="storefront-outline" label={t('yardSales.title')} selected onPress={() => router.push('/yard-sales')} />
        <Chip
          icon="grid-outline"
          label={t('popUps.title')}
          selected
          onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'pop_up' } })}
        />
        <Chip
          icon="calendar-outline"
          label={t('markets.title')}
          selected
          onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'market' } })}
        />
        {topLevel(categories.data ?? []).map((category) => (
          <Chip
            key={category.id}
            label={categoryName(category, locale)}
            onPress={() =>
              router.push({ pathname: '/category/[id]', params: { id: String(category.id) } })
            }
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <SearchHeader placeholder={t('discover.searchPlaceholder')} bell />
      <ItemFeed q={q} filters={filters} header={header} onClearFilters={resetFilters} />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.surface },
  header: { gap: Spacing.sm, marginHorizontal: -Spacing.md },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.md },
}));
