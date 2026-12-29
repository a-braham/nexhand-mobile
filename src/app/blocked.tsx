import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { users } from '@/lib/chat';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { UserLite } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/** Profile → Blocked members (`GET /v1/me/blocks`), with unblock. */
export default function BlockedScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [items, setItems] = useState<UserLite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await users.blocked()).data);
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

  const unblock = async (u: UserLite) => {
    setBusy(u.id);
    try {
      await users.unblock(u.id);
      setItems((list) => list?.filter((x) => x.id !== u.id) ?? list);
    } catch (e) {
      notify(t('common.error'), errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  if (error && !items) return <ErrorView message={error} onRetry={load} />;

  return (
    <FlatList
      style={styles.fill}
      data={items ?? []}
      keyExtractor={(u) => u.id}
      ListHeaderComponent={<Label variant="muted" style={styles.hint}>{t('blocked.hint')}</Label>}
      ListEmptyComponent={
        items ? (
          <EmptyView icon="ban-outline" title={t('blocked.empty')} />
        ) : (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        )
      }
      renderItem={({ item: u }) => (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            style={styles.who}
            onPress={() => router.push({ pathname: '/seller/[id]', params: { id: u.id, name: u.name ?? '' } })}>
            {u.avatar_url ? (
              <Image source={{ uri: u.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty]}>
                <Ionicons name="person" size={20} color={colors.inkMuted} />
              </View>
            )}
            <Label style={styles.name}>{u.name || t('chat.someone')}</Label>
          </Pressable>
          <Button variant="secondary" title={t('block.unblock')} onPress={() => unblock(u)} loading={busy === u.id} />
        </View>
      )}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  hint: { padding: Spacing.md },
  loading: { marginTop: Spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarEmpty: { backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1 },
}));
