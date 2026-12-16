import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';

import { AreaMap } from '@/components/area-map';
import { Badge, EmptyView, ErrorView, IconButton, LoadingView } from '@/components/common';
import { PhotoCarousel } from '@/components/photo-carousel';
import { Button, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { categoryName, useCategories } from '@/lib/catalog';
import { conversations } from '@/lib/chat';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useFavorites } from '@/lib/favorites';
import { formatDate, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRequireLogin } from '@/lib/require-login';
import { getItemDocument, type ItemDocument } from '@/lib/search';

/** Public item page, read from Meilisearch (`filter: id = "…"`), API-M1.md "Browsing". */
export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const favorites = useFavorites();
  const categories = useCategories();
  const [item, setItem] = useState<ItemDocument | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    try {
      setItem(await getItemDocument(id));
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  useEffect(() => {
    let cancelled = false;
    getItemDocument(id).then(
      (next) => {
        if (!cancelled) setItem(next);
      },
      (e: unknown) => {
        if (!cancelled) setError(errorMessage(t, e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  if (error && item === undefined) return <ErrorView message={error} onRetry={load} />;
  if (item === undefined) return <LoadingView />;
  if (item === null) {
    return (
      <EmptyView
        icon="eye-off-outline"
        title={t('item.unavailable')}
        body={t('item.unavailableHint')}
        action={<Button variant="link" title={t('common.back')} onPress={() => router.back()} />}
      />
    );
  }

  const mine = !!user && item.seller.id === user.id;
  const saved = favorites.isSaved(item.id);
  const leaf = item.category[item.category.length - 1];
  const category = categories.data?.find((c) => c.slug === leaf);

  const toggleSave = async () => {
    setSaving(true);
    try {
      await favorites.toggle(item.id);
    } catch (e) {
      notify(t('common.error'), errorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    const url = Linking.createURL(`/item/${item.id}`);
    const message = `${item.title} — ${formatRwf(item.price_rwf)}\n${url}`;
    if (Platform.OS === 'web' && !(globalThis.navigator && 'share' in globalThis.navigator)) {
      await Clipboard.setStringAsync(url);
      notify(t('item.linkCopied'));
      return;
    }
    try {
      await Share.share({ message, url, title: item.title });
    } catch {
      // user cancelled
    }
  };

  const report = () =>
    requireLogin(() =>
      router.push({ pathname: '/report', params: { targetType: 'item', targetId: item.id } })
    );

  const messageSeller = () =>
    requireLogin(async () => {
      setOpening(true);
      try {
        const conversation = await conversations.start(item.id);
        router.push({ pathname: '/chat/[id]', params: { id: conversation.id } });
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setOpening(false);
      }
    });

  const makeOffer = () =>
    requireLogin(() =>
      router.push({
        pathname: '/offer',
        params: { itemId: item.id, price: String(item.price_rwf), title: item.title },
      })
    );

  return (
    <View style={styles.fill}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={styles.headerActions}>
              <IconButton icon="share-outline" label={t('item.share')} onPress={share} />
              {!mine ? (
                <IconButton
                  icon={saved ? 'heart' : 'heart-outline'}
                  color={saved ? Colors.danger : Colors.text}
                  label={saved ? t('item.unsave') : t('item.save')}
                  onPress={() => requireLogin(toggleSave)}
                  disabled={saving}
                />
              ) : null}
            </View>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <PhotoCarousel photos={item.photos} />
        <View style={styles.body}>
          <View style={styles.badges}>
            {item.boost_score > 0 ? <Badge label={t('item.boosted')} tone="warning" /> : null}
            <Badge label={t(`condition.${item.condition}`)} />
            {item.negotiable ? <Badge label={t('item.negotiable')} tone="brand" /> : null}
          </View>
          <Label variant="title">{item.title}</Label>
          <View style={styles.priceRow}>
            <Label style={styles.price}>{formatRwf(item.price_rwf)}</Label>
            {item.original_price_rwf ? (
              <Label variant="muted" style={styles.original}>
                {formatRwf(item.original_price_rwf)}
              </Label>
            ) : null}
          </View>
          <Label variant="muted">
            {[
              category ? categoryName(category, locale) : null,
              `${item.sector}, ${item.district}`,
              formatDate(new Date(item.created_at * 1000).toISOString(), locale),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Label>
          {item.quantity_available > 1 ? (
            <Label variant="muted">{t('item.available', { count: item.quantity_available })}</Label>
          ) : null}

          {item.description ? <Label style={styles.description}>{item.description}</Label> : null}

          <Label variant="label">{t('item.seller')}</Label>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/seller/[id]',
                params: { id: item.seller.id, name: item.seller.name },
              })
            }
            style={({ pressed }) => [styles.seller, pressed && styles.pressed]}>
            {item.seller.avatar_url ? (
              <Image source={{ uri: item.seller.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty]}>
                <Ionicons name="person" size={22} color={Colors.textSecondary} />
              </View>
            )}
            <View style={styles.sellerText}>
              <View style={styles.sellerName}>
                <Label style={styles.bold}>{item.seller.name}</Label>
                {item.seller.verified ? (
                  <Ionicons name="checkmark-circle" size={16} color={Colors.brand} />
                ) : null}
              </View>
              <Label variant="muted">
                {item.seller.rating != null
                  ? t('seller.ratingSales', {
                      rating: item.seller.rating.toFixed(1),
                      count: item.seller.completed_sales,
                    })
                  : t('seller.sales', { count: item.seller.completed_sales })}
              </Label>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
          </Pressable>

          <Label variant="label">{t('item.area')}</Label>
          <AreaMap lat={item._geo.lat} lng={item._geo.lng} />
          <Label variant="muted">{t('item.areaHint', { sector: item.sector })}</Label>

          {!mine ? (
            <Button variant="link" title={t('item.report')} onPress={report} />
          ) : null}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {mine ? (
          <Button title={t('item.manage')} onPress={() => router.push('/listings')} />
        ) : (
          <>
            <Button title={t('item.messageSeller')} onPress={messageSeller} loading={opening} />
            {item.negotiable ? (
              <Button variant="secondary" title={t('item.makeOffer')} onPress={makeOffer} />
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: Spacing.xl },
  body: { padding: Spacing.md, gap: Spacing.sm },
  headerActions: { flexDirection: 'row', gap: Spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  price: { fontSize: 22, fontWeight: '700', color: Colors.brandDark },
  original: { textDecorationLine: 'line-through' },
  description: { marginVertical: Spacing.sm, lineHeight: 22 },
  seller: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
  },
  sellerText: { flex: 1 },
  sellerName: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  bold: { fontWeight: '600' },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarEmpty: { backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  footer: {
    padding: Spacing.md,
    gap: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    backgroundColor: Colors.background,
  },
});
