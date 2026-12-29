import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';

import { Chip, ErrorView, LoadingView, Notice } from '@/components/common';
import { EmptyState } from '@/components/states';
import { EventRow } from '@/components/event-bits';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useUser } from '@/lib/auth';
import { bookingErrorMessage, myPopUps, openOrganizerConsole, organizerApi } from '@/lib/bookings';
import { useI18n } from '@/lib/i18n';
import { marketsApi } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import type { OrganizerApplication, SaleEvent } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Filter = 'current' | 'past';
type Kind = 'pop_up' | 'market';

/**
 * Profile → Organizer. Organizers see their pop-ups and markets (`GET /v1/me/events?type=pop_up|market`,
 * cursor) and open one to check sellers in, review bookings or manage stalls. Creating pop-ups and
 * markets, venues, table and stall types, and the market's weekly rule is on the web console. Everyone else sees the application status or how to apply.
 */
export default function OrganizerScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const me = useUser();
  const [application, setApplication] = useState<OrganizerApplication | null | undefined>(undefined);
  const [status, setStatus] = useState<Filter>('current');
  const [kind, setKind] = useState<Kind>('pop_up');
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
        const page = kind === 'market' ? await marketsApi.mine({ status, limit: 20 }) : await myPopUps({ status, limit: 20 });
        setEvents(page.data);
        setCursor(page.next_cursor ?? null);
      }
      setError(null);
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    }
  }, [me.roles, status, kind, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'event.updated' || e.type === 'booking.updated' || e.type === 'stall.updated' || e.type === 'resync') load();
    if (e.type === 'notification.new' && e.notification.kind.startsWith('organizer.')) load();
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page =
        kind === 'market' ? await marketsApi.mine({ status, cursor, limit: 20 }) : await myPopUps({ status, cursor, limit: 20 });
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
        {(['pop_up', 'market'] as Kind[]).map((k) => (
          <Chip
            key={k}
            icon={k === 'market' ? 'storefront-outline' : 'grid-outline'}
            label={k === 'market' ? t('markets.title') : t('popUps.title')}
            selected={kind === k}
            onPress={() => {
              if (k === kind) return;
              setKind(k);
              setEvents(null);
            }}
          />
        ))}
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
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : undefined}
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
            <EmptyState
              icon="grid-outline"
              title={kind === 'market' ? t('organizer.emptyMarkets') : t('organizer.empty')}
              body={kind === 'market' ? t('organizer.emptyMarketsHint') : t('organizer.emptyHint')}
            />
          ) : (
            <ActivityIndicator color={colors.primary} style={styles.loading} />
          )
        }
        renderItem={({ item }) => (
          <EventRow
            event={item}
            onPress={() =>
              router.push({ pathname: item.type === 'market' ? '/organizer/market/[id]' : '/organizer/[id]', params: { id: item.id } })
            }
          />
        )}
      />
    </View>
  );
}

/** Not an organizer: the latest application's status, or the pitch and Apply. */
function ApplicationStatus({ application }: { application: OrganizerApplication | null }) {
  const styles = useStyles();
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

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  content: { padding: Spacing.md, gap: Spacing.md },
  section: { gap: Spacing.md },
  tabs: { flexGrow: 0 },
  tabsContent: { gap: Spacing.sm, padding: Spacing.md },
  header: { gap: Spacing.sm, marginBottom: Spacing.sm },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl, flexGrow: 1 },
  loading: { marginVertical: Spacing.lg },
}));
