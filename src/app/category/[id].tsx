import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, ErrorView, LoadingView } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { SearchHeader } from '@/components/search-header';
import { Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { categoryName, childrenOf, useCategories } from '@/lib/catalog';
import { useI18n } from '@/lib/i18n';
import { makeStyles } from '@/lib/theme';

/** Category page: subcategory chips + the feed filtered by `category = "<slug>"`. */
export default function CategoryScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { q, filters, resetFilters } = useBrowse();
  const categories = useCategories();
  const [subId, setSubId] = useState<number | null>(null);

  if (!categories.data) {
    return categories.error ? (
      <ErrorView message={categories.error} onRetry={categories.reload} />
    ) : (
      <LoadingView />
    );
  }

  const category = categories.data.find((c) => String(c.id) === id);
  if (!category) return <ErrorView message={t('category.notFound')} />;

  const subs = childrenOf(categories.data, category.id);
  const sub = subs.find((s) => s.id === subId);
  const slug = sub?.slug ?? category.slug;

  return (
    <View style={styles.safe}>
      <Stack.Screen options={{ title: categoryName(category, locale) }} />
      <SearchHeader placeholder={t('category.searchIn', { name: categoryName(category, locale) })} />
      <ItemFeed
        q={q}
        filters={{ ...filters, category: slug }}
        onClearFilters={resetFilters}
        header={
          subs.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsScroll}
              contentContainerStyle={styles.chips}>
              <Chip label={t('category.all')} selected={subId === null} onPress={() => setSubId(null)} />
              {subs.map((s) => (
                <Chip
                  key={s.id}
                  label={categoryName(s, locale)}
                  selected={s.id === subId}
                  onPress={() => setSubId(s.id)}
                />
              ))}
            </ScrollView>
          ) : undefined
        }
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.surface },
  chipsScroll: { marginHorizontal: -Spacing.md },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.md },
}));
