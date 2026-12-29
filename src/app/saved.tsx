import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';

import { Chip, EmptyView, ErrorView } from '@/components/common';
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

/** Profile → Saved (`GET /v1/me/favorites`, `Mobile · Saved · Default`): a grid of saved items; Sellers opens Following. */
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
      numColumns={2}
      columnWrapperStyle={styles.columns}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.chips}>
          <Chip
            label={items ? t('saved.tabItems', { count: items.length }) : t('profile.savedItems')}
            selected
          />
          <Chip label={t('saved.tabSellers')} onPress={() => router.push('/following')} />
        </View>
      }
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
        <View style={styles.card}>
          <Pressable
            accessibilityRole="button"
            disabled={!item.available}
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.item_id } })}
            style={({ pressed }) => pressed && styles.pressed}>
            <View style={styles.photoBox}>
              {item.photo_url ? (
                <Image source={{ uri: item.photo_url }} style={styles.photo} contentFit="cover" />
              ) : (
                <View style={[styles.photo, styles.photoEmpty]}>
                  <Ionicons name="image-outline" size={28} color={colors.inkMuted} />
                </View>
              )}
              {!item.available ? (
                <View style={styles.flag}>
                  <Ionicons name="ban-outline" size={13} color={colors.onAccent} />
                  <Label style={styles.flagText}>{t('saved.unavailable')}</Label>
                </View>
              ) : null}
            </View>
            <View style={styles.text}>
              <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
              <Label numberOfLines={2}>{item.title}</Label>
              {item.sector ? <Label variant="small">{item.sector}</Label> : null}
            </View>
          </Pressable>
          {/* Sibling, not child: nested buttons are invalid HTML on web. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('item.unsave')}
            onPress={() => unsave(item.item_id)}
            hitSlop={6}
            style={styles.heart}>
            <Ionicons name="heart" size={20} color={colors.danger} />
          </Pressable>
        </View>
      )}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { padding: Spacing.md, gap: Spacing.md, flexGrow: 1 },
  columns: { gap: Spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  loading: { marginVertical: Spacing.lg },
  card: {
    flex: 1,
    maxWidth: '50%',
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.7 },
  photoBox: { aspectRatio: 1 },
  photo: { width: '100%', height: '100%', backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  flag: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: c.accent,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '75%',
  },
  flagText: { color: c.onAccent, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  heart: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { padding: Spacing.sm + 4, gap: 2 },
  price: { fontSize: 17, fontWeight: '800' },
}));
