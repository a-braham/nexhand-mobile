/** Feed card for an item from Meilisearch (photo, title, price, sector, condition, badges). */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/common';
import { YardSaleBadge } from '@/components/event-bits';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { ItemDocument } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

export function ItemCard({ item }: { item: ItemDocument }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const photo = item.photos[0]?.url;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatRwf(item.price_rwf)}`}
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
        {item.boost_score > 0 ? (
          <View style={styles.boost}>
            <Badge label={t('item.boosted')} tone="warning" />
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
        <Label numberOfLines={2} style={styles.title}>
          {item.title}
        </Label>
        <Label variant="muted" numberOfLines={1} style={styles.meta}>
          {item.sector} · {t(`condition.${item.condition}`)}
        </Label>
        {item.negotiable ? <Label style={styles.negotiable}>{t('item.negotiable')}</Label> : null}
        {item.event ? <YardSaleBadge event={item.event} /> : null}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.8 },
  photoWrap: { position: 'relative' },
  photo: { width: '100%', aspectRatio: 1, backgroundColor: c.muted },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  boost: { position: 'absolute', top: Spacing.sm, left: Spacing.sm },
  body: { padding: Spacing.sm, gap: 2 },
  price: { fontSize: 16, fontWeight: '700' },
  title: { fontSize: 14 },
  meta: { fontSize: 13 },
  negotiable: { fontSize: 12, color: c.primary, fontWeight: '600' },
}));
