import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Badge, EmptyView, ErrorView, IconButton } from '@/components/common';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useFavorites } from '@/lib/favorites';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { favorites as favoritesApi } from '@/lib/listings';
import type { FavoriteCard } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Profile → Saved (`GET /v1/me/favorites`). */
export default function SavedScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const favorites = useFavorites();
  const [items, setItems] = useState<FavoriteCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems((await favoritesApi.list()).data);
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const unsave = async (itemId: string) => {
    try {
      if (favorites.isSaved(itemId)) await favorites.toggle(itemId);
      else await favoritesApi.remove(itemId);
      setItems((list) => (list ?? []).filter((f) => f.item_id !== itemId));
    } catch (e) {
      notify(t('common.error'), errorMessage(t, e));
    }
  };

  if (error && !items) return <ErrorView message={error} onRetry={load} />;

  return (
    <FlatList
      style={styles.fill}
      data={items ?? []}
      keyExtractor={(f) => f.item_id}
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
      ListEmptyComponent={
        items ? (
          <EmptyView icon="heart-outline" title={t('saved.empty')} body={t('saved.emptyHint')} />
        ) : (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            disabled={!item.available}
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.item_id } })}
            style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
            {item.photo_url ? (
              <Image source={{ uri: item.photo_url }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={styles.thumb} />
            )}
            <View style={styles.text}>
              <Label numberOfLines={1} style={styles.bold}>
                {item.title}
              </Label>
              <Label variant="muted">
                {formatRwf(item.price_rwf)} · {item.sector}
              </Label>
              {!item.available ? <Badge label={t('saved.unavailable')} /> : null}
            </View>
          </Pressable>
          {/* Sibling, not child: nested buttons are invalid HTML on web. */}
          <IconButton icon="heart" color={colors.danger} label={t('item.unsave')} onPress={() => unsave(item.item_id)} />
        </View>
      )}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  list: { padding: Spacing.md, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  pressed: { opacity: 0.7 },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm, backgroundColor: c.muted },
  text: { flex: 1, gap: 4 },
  bold: { fontWeight: '600' },
}));
