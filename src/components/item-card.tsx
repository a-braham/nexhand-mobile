/**
 * Feed card for an item from Meilisearch (`Mobile · Discover · Default`): photo with the event badge and a
 * heart, then price, title and "area · distance".
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge } from '@/components/common';
import { EventBadge } from '@/components/event-bits';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useBrowse } from '@/lib/browse';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useFavorites } from '@/lib/favorites';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRequireLogin } from '@/lib/require-login';
import { distanceKm, formatKm, type ItemDocument } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

export function ItemCard({ item }: { item: ItemDocument }) {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { filters } = useBrowse();
  const favorites = useFavorites();
  const requireLogin = useRequireLogin();
  const [saving, setSaving] = useState(false);
  const photo = item.photos[0]?.url;
  const mine = !!user && item.seller.id === user.id;
  const saved = favorites.isSaved(item.id);
  const km = filters.nearMe ? distanceKm(filters.nearMe, item._geo) : null;
  const meta = [item.sector, km != null ? formatKm(km, locale) : null].filter(Boolean).join(' · ');

  const toggleSave = () =>
    requireLogin(async () => {
      setSaving(true);
      try {
        await favorites.toggle(item.id);
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setSaving(false);
      }
    });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatRwf(item.price_rwf)}, ${meta}`}
      onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.photoWrap}>
        {photo ? (
          <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.photo, styles.noPhoto]}>
            <Ionicons name="image-outline" size={32} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.overlayTop}>
          <View style={styles.badges}>
            {item.event ? <EventBadge event={item.event} /> : null}
            {item.boost_score > 0 && !item.event ? <Badge label={t('item.boosted')} tone="accent" /> : null}
          </View>
          {!mine ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved ? t('item.unsave') : t('item.save')}
              accessibilityState={{ selected: saved, busy: saving }}
              onPress={toggleSave}
              disabled={saving}
              hitSlop={6}
              style={({ pressed }) => [styles.heart, pressed && styles.pressed]}>
              <Ionicons
                name={saved ? 'heart' : 'heart-outline'}
                size={20}
                color={saved ? colors.danger : colors.ink}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.body}>
        <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
        <Label numberOfLines={2} style={styles.title}>
          {item.title}
        </Label>
        <Label variant="small" numberOfLines={1}>
          {meta}
        </Label>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.8 },
  photoWrap: { position: 'relative' },
  photo: { width: '100%', aspectRatio: 1, backgroundColor: c.muted },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  overlayTop: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    right: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  badges: { flexShrink: 1 },
  heart: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: Spacing.sm + 4, gap: 2 },
  price: { fontSize: 17, fontWeight: '800', color: c.ink },
  title: { fontSize: 15, color: c.inkMuted },
}));
