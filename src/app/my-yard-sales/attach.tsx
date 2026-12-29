import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, ItemStatusBadge, LoadingView, Notice } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { bookingErrorMessage, bookingsApi } from '@/lib/bookings';
import { attachReason, eventErrorMessage, eventsApi } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { marketErrorMessage, stallsApi } from '@/lib/markets';
import { useI18n } from '@/lib/i18n';
import type { AttachFailure, Item } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * Pick my items to bring to a yard sale (`GET /v1/me/items`: draft, active, expired →
 * `POST /v1/events/{id}/items`), or to my table at a pop-up when `bookingId` is given
 * (`POST /v1/bookings/{id}/items`, API-M4.md), or to my market stall when `stallId` is given
 * (`POST /v1/stalls/{id}/items`, API-M5.md: covered while the stall is paid). Items already at another sale can't be picked. Any
 * the API refuses are listed with the reason (`failed`).
 */
export default function AttachItemsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { eventId, bookingId, stallId } = useLocalSearchParams<{ eventId: string; bookingId?: string; stallId?: string }>();
  const { t } = useI18n();
  const [items, setItems] = useState<Item[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<AttachFailure[]>([]);

  const load = useCallback(async () => {
    try {
      const all = await eventsApi.attachable();
      setItems(all.filter((i) => i.event_id !== eventId));
      setError(null);
    } catch (e) {
      setError(eventErrorMessage(t, e));
    }
  }, [eventId, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (!items) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    setSaving(true);
    setError(null);
    setFailed([]);
    try {
      const ids = [...selected];
      const result = stallId
        ? await stallsApi.attach(stallId, ids)
        : bookingId
          ? await bookingsApi.attach(bookingId, ids)
          : await eventsApi.attach(eventId, ids);
      if (result.failed.length === 0) {
        router.back();
        return;
      }
      setFailed(result.failed);
      const attached = new Set(result.attached);
      setItems((list) => (list ?? []).filter((i) => !attached.has(i.id)));
      setSelected(new Set(result.failed.map((f) => f.item_id)));
    } catch (e) {
      setError(stallId ? marketErrorMessage(t, e) : bookingId ? bookingErrorMessage(t, e) : eventErrorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  const titleOf = (id: string) => items.find((i) => i.id === id)?.title ?? id.slice(0, 8);

  return (
    <View style={styles.fill}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Label variant="muted">{stallId ? t('stall.items.attachHint') : bookingId ? t('booking.items.attachHint') : t('yardSale.attach.hint')}</Label>
            {failed.length ? (
              <Notice tone="warning">
                <Label style={styles.bold}>{t('yardSale.attach.someFailed', { count: failed.length })}</Label>
                {failed.map((f) => (
                  <Label key={f.item_id}>
                    {titleOf(f.item_id)}: {attachReason(t, f.reason)}
                  </Label>
                ))}
              </Notice>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyView
            icon="pricetags-outline"
            title={t('yardSale.attach.empty')}
            action={<Button variant="link" title={t('listings.post')} onPress={() => router.navigate('/sell')} />}
          />
        }
        renderItem={({ item }) => {
          const elsewhere = !!item.event_id && item.event_id !== eventId;
          const checked = selected.has(item.id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: elsewhere }}
              disabled={elsewhere}
              onPress={() => toggle(item.id)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed, elsewhere && styles.disabled]}>
              <Ionicons
                name={checked ? 'checkbox' : 'square-outline'}
                size={22}
                color={checked ? colors.primary : colors.inkMuted}
              />
              {item.photos[0] ? (
                <Image source={{ uri: item.photos[0].url }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={styles.thumb} />
              )}
              <View style={styles.fill}>
                <Label numberOfLines={1}>{item.title}</Label>
                <Label variant="muted" style={styles.small}>
                  {formatRwf(item.price_rwf)}
                </Label>
                {elsewhere ? (
                  <Label variant="muted" style={styles.small}>
                    {t('yardSale.attachReason.at_other_event')}
                  </Label>
                ) : (
                  <ItemStatusBadge status={item.status} />
                )}
              </View>
            </Pressable>
          );
        }}
      />
      <View style={styles.footer}>
        {error ? <Label variant="error">{error}</Label> : null}
        <Button
          title={t('yardSale.attach.submit', { count: selected.size })}
          onPress={submit}
          loading={saving}
          disabled={selected.size === 0}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  list: { padding: Spacing.md, flexGrow: 1 },
  header: { gap: Spacing.sm, marginBottom: Spacing.sm },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
  thumb: { width: 56, height: 56, borderRadius: Radius.sm, backgroundColor: c.muted },
  footer: {
    padding: Spacing.md,
    gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
}));
