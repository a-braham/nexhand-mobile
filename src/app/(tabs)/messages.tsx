import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { previewText } from '@/components/chat-bits';
import { Avatar, CountBadge, EmptyView, ErrorView, Segmented } from '@/components/common';
import { LoginPrompt } from '@/components/login-prompt';
import { OrdersList } from '@/components/orders-list';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { conversations } from '@/lib/chat';
import { errorMessage } from '@/lib/errors';
import { formatStamp } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRealtime, useRealtimeEvent } from '@/lib/realtime';
import type { Conversation, OrderRole } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Tab = 'chats' | OrderRole;

/**
 * Orders & Chat tab (D1, `Mobile · Orders & Chat`): Chats (my conversations, most recent first, with unread
 * counts) · Buying · Selling (my orders). `?tab=buyer|seller` opens on an orders list.
 */
export default function OrdersChatScreen() {
  const styles = useStyles();
  const { user } = useAuth();
  const { t } = useI18n();
  const { unreadMessages } = useRealtime();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'buyer' || params.tab === 'seller' ? params.tab : 'chats');
  if (!user) {
    return <LoginPrompt icon="chatbubbles-outline" title={t('ordersChat.title')} body={t('auth.toChat')} />;
  }
  const segments = (
    <Segmented<Tab>
      value={tab}
      onChange={setTab}
      options={[
        { value: 'chats', label: t('ordersChat.chats'), badge: unreadMessages },
        { value: 'buyer', label: t('ordersChat.buying') },
        { value: 'seller', label: t('ordersChat.selling') },
      ]}
    />
  );
  return (
    <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Label variant="title">{t('ordersChat.title')}</Label>
        {segments}
      </View>
      {tab === 'chats' ? <Inbox /> : <OrdersList key={tab} role={tab} />}
    </SafeAreaView>
  );
}

function Inbox() {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { refreshCounts } = useRealtime();
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await conversations.list({ limit: 20 });
      setItems(page.data);
      setCursor(page.next_cursor ?? null);
      setError(null);
      refreshCounts();
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [t, refreshCounts]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if (event.type === 'message.new' || event.type === 'offer.updated' || event.type === 'resync') load();
  });

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await conversations.list({ cursor, limit: 20 });
      setItems((list) => [...(list ?? []), ...page.data.filter((c) => !list?.some((x) => x.id === c.id))]);
      setCursor(page.next_cursor ?? null);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setLoadingMore(false);
    }
  };

  const body = () => {
    if (error && !items) return <ErrorView message={error} onRetry={load} />;
    return (
      <FlatList
        style={styles.fill}
        data={items ?? []}
        keyExtractor={(c) => c.id}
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
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          items ? (
            <EmptyView icon="chatbubbles-outline" title={t('inbox.empty')} body={t('inbox.emptyHint')} />
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
        renderItem={({ item: c }) => {
          const last = c.last_message;
          const preview = last ? previewText(t, last, last.sender_id === user?.id) : '';
          const name = c.other.name || t('chat.someone');
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('inbox.rowLabel', { name, title: c.item.title, count: c.unread })}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Avatar uri={c.other.avatar_url} name={c.other.name} size={52} />
              <View style={styles.text}>
                <View style={styles.top}>
                  <Label numberOfLines={1} style={styles.name}>
                    {name}
                  </Label>
                  <Label variant="small" style={styles.stamp}>
                    {formatStamp(c.last_message_at, locale)}
                  </Label>
                </View>
                <View style={styles.top}>
                  <Label numberOfLines={2} style={[styles.preview, c.unread > 0 && styles.unread]}>
                    {c.blocked ? t('inbox.blocked') : preview}
                  </Label>
                  {c.unread > 0 ? (
                    <View style={styles.unreadWrap}>
                      <CountBadge count={c.unread} />
                    </View>
                  ) : null}
                </View>
                <View style={[styles.chip, c.role === 'seller' && styles.chipMine]}>
                  <View style={[styles.dot, c.role === 'seller' && styles.dotMine]} />
                  <Label numberOfLines={1} style={styles.chipText}>
                    {c.item.title}
                    {c.role === 'seller' ? ` · ${t('inbox.yourItem')}` : ''}
                  </Label>
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    );
  };

  return body();
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  header: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: Spacing.sm, gap: Spacing.md },
  loading: { marginTop: Spacing.xl },
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  pressed: { opacity: 0.6 },
  text: { flex: 1, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  name: { flex: 1, fontSize: 17, fontWeight: '700' },
  stamp: { marginTop: 2 },
  preview: { flex: 1, fontSize: 15, color: c.inkMuted },
  unread: { color: c.ink, fontWeight: '700' },
  unreadWrap: { minWidth: 22, height: 20 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: c.muted,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipMine: { backgroundColor: c.primarySoft },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.inkMuted },
  dotMine: { backgroundColor: c.primaryStrong },
  chipText: { fontSize: 13, fontWeight: '700', color: c.ink, flexShrink: 1 },
}));
