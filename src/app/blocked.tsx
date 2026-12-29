import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';

import { Avatar, EmptyView, ErrorView } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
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
      contentContainerStyle={styles.list}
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
            <Avatar uri={u.avatar_url} name={u.name} size={44} />
            <Label style={styles.name}>{u.name || t('chat.someone')}</Label>
          </Pressable>
          <Button variant="soft" title={t('block.unblock')} onPress={() => unblock(u)} loading={busy === u.id} />
        </View>
      )}
    />
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { padding: Spacing.md, gap: Spacing.sm, flexGrow: 1 },
  hint: { marginBottom: Spacing.sm },
  loading: { marginTop: Spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  who: { flex: 1, minWidth: 160, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  name: { flex: 1, fontWeight: '600' },
}));
