import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Centered, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { Category, ListResponse } from '@/lib/types';

type Group = { parent: Category; children: Category[] };

function groupCategories(categories: Category[]): Group[] {
  const parents = categories.filter((c) => c.parent_id === null);
  return parents.map((parent) => ({
    parent,
    children: categories.filter((c) => c.parent_id === parent.id),
  }));
}

async function fetchGroups(): Promise<Group[]> {
  const res = await api.get<ListResponse<Category>>('/v1/categories', { auth: false });
  return groupCategories(res.data);
}

/** Discover — M0 shows categories from the API; the item feed arrives in M1 (Meilisearch). */
export default function DiscoverScreen() {
  const { t, locale } = useI18n();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      fetchGroups().then(
        (next) => {
          setGroups(next);
          setError(null);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : t('common.error'))
      ),
    [t]
  );

  useEffect(() => {
    let cancelled = false;
    fetchGroups().then(
      (next) => {
        if (!cancelled) setGroups(next);
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : t('common.error'));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [t]);

  const name = (c: Category) => (locale === 'rw' ? c.name_rw : c.name_en);

  if (!groups && !error) {
    return (
      <Centered>
        <ActivityIndicator color={Colors.brand} />
      </Centered>
    );
  }

  if (error && !groups) {
    return (
      <Centered>
        <Label variant="error">{error}</Label>
        <Button title={t('common.retry')} onPress={load} />
      </Centered>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <FlatList
        data={groups ?? []}
        keyExtractor={(g) => String(g.parent.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={<Label variant="title">{t('discover.categories')}</Label>}
        ListEmptyComponent={<Label variant="muted">{t('discover.empty')}</Label>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Label variant="subtitle">{name(item.parent)}</Label>
            {item.children.length > 0 ? (
              <View style={styles.chips}>
                {item.children.map((child) => (
                  <View key={child.id} style={styles.chip}>
                    <Label variant="muted">{name(child)}</Label>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  list: { padding: Spacing.md, gap: Spacing.md },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    backgroundColor: Colors.background,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
});
