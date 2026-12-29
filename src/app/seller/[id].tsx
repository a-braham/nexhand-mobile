import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { users } from '@/lib/chat';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRequireLogin } from '@/lib/require-login';
import { EMPTY_FILTERS, quote } from '@/lib/search';
import type { PublicUser } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

/**
 * A member's public profile (`GET /v1/users/{id}`, works with no listings) and their live
 * items (Meilisearch `seller.id = "…"`). Logged-in members can block / unblock and report.
 */
export default function SellerScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const self = user?.id === id;
  const userId = user?.id;
  // `blocked_by_me` is only set when signed in (null for guests).
  const blocked = profile?.blocked_by_me ?? null;

  // Reload when the signed-in user changes, so `blocked_by_me` matches the session.
  useEffect(() => {
    let cancelled = false;
    users.get(id).then(
      (p) => {
        if (!cancelled) setProfile(p);
      },
      () => {
        if (!cancelled) setMissing(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, userId]);

  const displayName = profile?.name || name || t('chat.someone');

  const toggleBlock = () =>
    requireLogin(async () => {
      // Re-read: the action may run right after logging in.
      const fresh = await users.get(id).catch(() => null);
      const isBlocked = fresh?.blocked_by_me ?? !!blocked;
      if (!isBlocked) {
        const ok = await confirm(t('block.confirmTitle', { name: displayName }), t('block.confirmBody'), {
          ok: t('block.block'),
          cancel: t('common.cancel'),
          destructive: true,
        });
        if (!ok) return;
      }
      setBusy(true);
      try {
        if (isBlocked) await users.unblock(id);
        else await users.block(id);
        setProfile((p) => (p ? { ...p, blocked_by_me: !isBlocked } : p));
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setBusy(false);
      }
    });

  const report = () =>
    requireLogin(() => router.push({ pathname: '/report', params: { targetType: 'user', targetId: id } }));

  const header = (
    <View style={styles.header}>
      <View style={styles.identity}>
        {profile?.avatar_url ? (
          <Image source={{ uri: profile.avatar_url }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarEmpty]}>
            <Ionicons name="person" size={28} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <View style={styles.nameRow}>
            <Label variant="subtitle">{displayName}</Label>
            {profile?.verified ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
          </View>
          {profile ? (
            <Label variant="muted">
              {t('seller.memberSince', { date: formatDate(profile.member_since, locale) })} ·{' '}
              {t('seller.activeListings', { count: profile.active_listings })}
            </Label>
          ) : missing ? (
            <Label variant="muted">{t('seller.notFound')}</Label>
          ) : null}
          {blocked ? <Badge label={t('block.youBlocked')} tone="danger" /> : null}
        </View>
      </View>
      {profile?.storefront_slug ? (
        <Button
          title={t('storefront.visit')}
          onPress={() => router.push({ pathname: '/s/[slug]', params: { slug: profile.storefront_slug! } })}
        />
      ) : null}
      {!self && !missing ? (
        <View style={styles.actions}>
          <View style={styles.fill}>
            <Button
              variant={blocked ? 'secondary' : 'danger'}
              title={blocked ? t('block.unblock') : t('block.block')}
              onPress={toggleBlock}
              loading={busy}
            />
          </View>
          <View style={styles.fill}>
            <Button variant="secondary" title={t('seller.report')} onPress={report} />
          </View>
        </View>
      ) : null}
      <Label variant="label">{t('seller.items')}</Label>
    </View>
  );

  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title: displayName }} />
      <ItemFeed
        filters={EMPTY_FILTERS}
        extraFilter={[`seller.id = ${quote(id)}`]}
        header={header}
        emptyTitle={t('seller.empty')}
        emptyBody=""
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  header: { gap: Spacing.md, paddingBottom: Spacing.sm },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarEmpty: { backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: Spacing.sm },
}));
