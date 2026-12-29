import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { ErrorView } from '@/components/common';
import { EmptyState } from '@/components/states';
import { EventRow } from '@/components/event-bits';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { eventPath } from '@/lib/bookings';
import { eventErrorMessage, eventsApi } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { SaleEvent } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Profile → My RSVPs (`GET /v1/me/rsvps`): upcoming and running, plus the last 7 days' ended or cancelled. */
export default function RsvpsScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [events, setEvents] = useState<SaleEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setEvents((await eventsApi.rsvps()).data);
      setError(null);
    } catch (e) {
      setError(eventErrorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'event.updated' || e.type === 'resync') load();
  });

  if (error && !events) return <ErrorView message={error} onRetry={load} />;

  return (
    <View style={styles.fill}>
      <FlatList
        data={events ?? []}
        keyExtractor={(e) => e.id}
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
          events ? (
            <EmptyState
              icon="calendar-outline"
              title={t('rsvps.empty')}
              body={t('rsvps.emptyHint')}
              action={<Button variant="link" title={t('yardSales.title')} onPress={() => router.push('/yard-sales')} />}
            />
          ) : (
            <ActivityIndicator color={colors.primary} style={styles.loading} />
          )
        }
        renderItem={({ item }) => (
          <EventRow event={item} onPress={() => router.push({ pathname: eventPath(item.type), params: { id: item.id } })} />
        )}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
}));
