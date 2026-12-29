import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { previewText } from '@/components/chat-bits';
import { EmptyView, ErrorView, IconButton } from '@/components/common';
import { LoginPrompt } from '@/components/login-prompt';
import { CountBadge, NotificationBell } from '@/components/notification-bell';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { conversations } from '@/lib/chat';
import { errorMessage } from '@/lib/errors';
import { formatStamp } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRealtime, useRealtimeEvent } from '@/lib/realtime';
import type { Conversation } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Messages tab: my conversations, most recent first, with unread counts. */
export default function MessagesScreen() {
  const { user } = useAuth();
  const { t } = useI18n();
  if (!user) {
    return <LoginPrompt icon="chatbubbles-outline" title={t('tabs.messages')} body={t('auth.toChat')} />;
  }
  return <Inbox />;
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
              {c.item.photo_url ? (
                <Image source={{ uri: c.item.photo_url }} style={styles.photo} contentFit="cover" />
              ) : (
                <View style={[styles.photo, styles.photoEmpty]}>
                  <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
                </View>
              )}
              <View style={styles.text}>
                <View style={styles.top}>
                  <Label numberOfLines={1} style={[styles.name, c.unread > 0 && styles.bold]}>
                    {name}
                  </Label>
                  <Label variant="muted" style={styles.stamp}>
                    {formatStamp(c.last_message_at, locale)}
                  </Label>
                </View>
                <Label variant="muted" numberOfLines={1} style={styles.title}>
                  {c.item.title}
                  {c.role === 'seller' ? ` · ${t('inbox.yourItem')}` : ''}
                </Label>
                <View style={styles.top}>
                  <Label numberOfLines={1} style={[styles.preview, c.unread > 0 && styles.bold]}>
                    {c.blocked ? t('inbox.blocked') : preview}
                  </Label>
                  {c.unread > 0 ? (
                    <View style={styles.unreadWrap}>
                      <CountBadge count={c.unread} />
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    );
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Label variant="title">{t('tabs.messages')}</Label>
        <View style={styles.headerActions}>
          <IconButton icon="receipt-outline" label={t('orders.title')} onPress={() => router.push('/orders')} />
          <NotificationBell />
        </View>
      </View>
      {body()}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  loading: { marginTop: Spacing.xl },
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  pressed: { opacity: 0.6 },
  photo: { width: 56, height: 56, borderRadius: Radius.sm, backgroundColor: c.muted },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { flex: 1, fontSize: 16 },
  bold: { fontWeight: '700' },
  stamp: { fontSize: 12 },
  title: { fontSize: 13 },
  preview: { flex: 1, fontSize: 14, color: c.inkMuted },
  unreadWrap: { width: 22, height: 18 },
}));
