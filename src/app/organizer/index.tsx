import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, EmptyView, ErrorView, LoadingView, Notice } from '@/components/common';
import { EventRow } from '@/components/event-bits';
import { Button, Label } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/lib/auth';
import { bookingErrorMessage, myPopUps, openOrganizerConsole, organizerApi } from '@/lib/bookings';
import { useI18n } from '@/lib/i18n';
import { useRealtimeEvent } from '@/lib/realtime';
import type { OrganizerApplication, SaleEvent } from '@/lib/types';

type Filter = 'current' | 'past';

/**
 * Profile → Organizer. Organizers see their pop-ups (`GET /v1/me/events?type=pop_up`, cursor) and
 * open one to check sellers in or review bookings. Creating pop-ups, venues and table types is on
 * the web console. Everyone else sees the application status or how to apply.
 */
export default function OrganizerScreen() {
  const { t } = useI18n();
  const me = useUser();
  const [application, setApplication] = useState<OrganizerApplication | null | undefined>(undefined);
  const [status, setStatus] = useState<Filter>('current');
  const [events, setEvents] = useState<SaleEvent[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // `roles` comes from login / `GET /v1/me`; a fresh approval shows through the application too.
  const isOrganizer = me.roles.includes('organizer') || application?.status === 'approved';

  const load = useCallback(async () => {
    try {
      const app = await organizerApi.application();
      setApplication(app);
      if (me.roles.includes('organizer') || app?.status === 'approved') {
        const page = await myPopUps({ status, limit: 20 });
        setEvents(page.data);
        setCursor(page.next_cursor ?? null);
      }
      setError(null);
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    }
  }, [me.roles, status, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'event.updated' || e.type === 'booking.updated' || e.type === 'resync') load();
    if (e.type === 'notification.new' && e.notification.kind.startsWith('organizer.')) load();
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await myPopUps({ status, cursor, limit: 20 });
      setEvents((current) => [...(current ?? []), ...page.data]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  if (application === undefined) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  if (!isOrganizer) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <ApplicationStatus application={application} />
      </ScrollView>
    );
  }

  return (
    <View style={styles.fill}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {(['current', 'past'] as Filter[]).map((s) => (
          <Chip
            key={s}
            label={s === 'current' ? t('myYardSales.current') : t('myYardSales.past')}
            selected={status === s}
            onPress={() => {
              if (s === status) return;
              setStatus(s);
              setEvents(null);
            }}
          />
        ))}
      </ScrollView>
      <FlatList
        data={events ?? []}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.list}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={Colors.brand} style={styles.loading} /> : undefined}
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
        ListHeaderComponent={
          <View style={styles.header}>
            <Notice tone="info">
              <Label>{t('organizer.webOnly')}</Label>
              <Button variant="link" title={t('organizer.openWeb')} onPress={openOrganizerConsole} />
            </Notice>
            {error ? <Label variant="error">{error}</Label> : null}
          </View>
        }
        ListEmptyComponent={
          events ? (
            <EmptyView icon="grid-outline" title={t('organizer.empty')} body={t('organizer.emptyHint')} />
          ) : (
            <ActivityIndicator color={Colors.brand} style={styles.loading} />
          )
        }
        renderItem={({ item }) => (
          <EventRow event={item} onPress={() => router.push({ pathname: '/organizer/[id]', params: { id: item.id } })} />
        )}
      />
    </View>
  );
}

/** Not an organizer: the latest application's status, or the pitch and Apply. */
function ApplicationStatus({ application }: { application: OrganizerApplication | null }) {
  const { t } = useI18n();
  const apply = () => router.push('/organizer/apply');
  if (!application) {
    return (
      <View style={styles.section}>
        <Label variant="subtitle">{t('organizer.pitchTitle')}</Label>
        <Label>{t('organizer.pitchBody')}</Label>
        <Label variant="muted">{t('organizer.pitchNeeds')}</Label>
        <Button title={t('organizer.apply')} onPress={apply} />
      </View>
    );
  }
  if (application.status === 'pending') {
    return (
      <Notice tone="info">
        <Label variant="subtitle">{t('organizer.pendingTitle')}</Label>
        <Label>{t('organizer.pendingBody', { org: application.org_name })}</Label>
      </Notice>
    );
  }
  return (
    <View style={styles.section}>
      <Notice tone="danger">
        <Label variant="subtitle">{t('organizer.rejectedTitle')}</Label>
        {application.reason ? <Label>{application.reason}</Label> : null}
      </Notice>
      <Button title={t('organizer.applyAgain')} onPress={apply} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, gap: Spacing.md },
  section: { gap: Spacing.md },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  header: { gap: Spacing.sm, marginBottom: Spacing.sm },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
});
