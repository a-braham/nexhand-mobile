import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { EmptyView, ErrorView, PaymentStatusBadge } from '@/components/common';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { payments } from '@/lib/listings';
import type { Payment } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Profile → Payments history (`GET /v1/payments`, newest first, cursor pagination). */
export default function PaymentsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const [items, setItems] = useState<Payment[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await payments.list({ limit: 20 });
      setItems(page.data);
      setCursor(page.next_cursor ?? null);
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

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await payments.list({ cursor, limit: 20 });
      setItems((list) => [...(list ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  if (error && !items) return <ErrorView message={error} onRetry={load} />;

  return (
    <FlatList
      style={styles.fill}
      data={items ?? []}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.list}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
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
          <EmptyView icon="card-outline" title={t('payments.empty')} />
        ) : (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/payment/[id]', params: { id: item.id } })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View style={styles.text}>
            <Label style={styles.bold}>{t(`paymentPurpose.${item.purpose}`)}</Label>
            <Label variant="small">
              {formatDateTime(item.created_at, locale)} · {t(methodKey(item.instructions.method))}
            </Label>
            <Label variant="small">{item.reference_code}</Label>
          </View>
          <View style={styles.right}>
            <Label style={styles.amount}>{formatRwf(item.amount_rwf)}</Label>
            <PaymentStatusBadge status={item.status} />
          </View>
        </Pressable>
      )}
    />
  );
}

function methodKey(method: string) {
  if (method === 'momo_openapi') return 'payments.method.prompt' as const;
  if (method === 'telerivet') return 'payments.method.sms' as const;
  if (method === 'mock') return 'payments.method.mock' as const;
  return 'payments.method.code' as const;
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { padding: Spacing.md, flexGrow: 1, gap: Spacing.sm + 4 },
  loading: { marginVertical: Spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 6 },
  bold: { fontWeight: '700', fontSize: 16 },
  amount: { fontWeight: '800', fontSize: 16, fontVariant: ['tabular-nums'] },
}));
