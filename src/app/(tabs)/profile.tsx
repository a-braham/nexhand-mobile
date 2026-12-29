import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, type IconName, RoundButton } from '@/components/common';
import { LoginPrompt } from '@/components/login-prompt';
import { useMonthYear, VerifiedBadge } from '@/components/reputation';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth, useUser } from '@/lib/auth';
import { users } from '@/lib/chat';
import { useI18n } from '@/lib/i18n';
import { formatPhone } from '@/lib/phone';
import { makeStyles, useColors } from '@/lib/theme';
import type { PublicUser } from '@/lib/types';

/** Profile (`Mobile · Profile · Default`): who I am, my reputation, and the account hub (D2). */
export default function ProfileScreen() {
  const { user } = useAuth();
  return user ? <MemberProfile /> : <GuestProfile />;
}

function GuestProfile() {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <LoginPrompt icon="person-circle-outline" title={t('tabs.profile')} body={t('auth.toProfile')}>
      <View style={styles.guestSettings}>
        <Button
          variant="outline"
          icon="settings-outline"
          title={t('settings.guestLink')}
          onPress={() => router.push('/settings')}
        />
      </View>
    </LoginPrompt>
  );
}

function MemberProfile() {
  const styles = useStyles();
  const user = useUser();
  const { t } = useI18n();
  const monthYear = useMonthYear();
  const [me, setMe] = useState<PublicUser | null>(null);
  const verified = user.roles.includes('verified_seller');
  const organizer = user.roles.includes('organizer');

  // My public profile carries the reputation counts and the storefront link.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      users.get(user.id).then(
        (profile) => {
          if (!cancelled) setMe(profile);
        },
        () => undefined
      );
      return () => {
        cancelled = true;
      };
    }, [user.id])
  );

  const rep = me?.reputation;
  const stats: { value: number; label: string }[] = rep
    ? [
        { value: rep.completed_sales, label: t('profile.stat.sales') },
        { value: me.active_listings, label: t('profile.stat.listings') },
        ...(rep.followers != null ? [{ value: rep.followers, label: t('profile.stat.followers') }] : []),
        { value: rep.disputes_lost, label: t('profile.stat.disputesLost') },
      ]
    : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <RoundButton icon="settings-outline" label={t('settings.title')} onPress={() => router.push('/settings')} />
        </View>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.editProfile')}
            onPress={() => router.push('/settings/profile')}>
            <Avatar uri={user.avatar_url} name={user.name} size={104} />
          </Pressable>
          <View style={styles.nameRow}>
            <Label variant="title" style={styles.name}>
              {user.name || formatPhone(user.phone)}
            </Label>
            {verified ? <VerifiedBadge /> : null}
          </View>
          {me ? (
            <Label variant="muted" style={styles.center}>
              {t('reputation.memberSince', { date: monthYear(me.member_since) })}
            </Label>
          ) : null}
        </View>

        {stats.length ? (
          <View style={styles.stats}>
            {stats.map((stat) => (
              <View key={stat.label} style={styles.stat}>
                <Label style={styles.statValue}>{stat.value}</Label>
                <Label variant="small" style={styles.center} numberOfLines={2}>
                  {stat.label}
                </Label>
              </View>
            ))}
          </View>
        ) : null}

        <HubCard
          icon="pricetag-outline"
          title={t('profile.myListings')}
          subtitle={me ? t('profile.listingsActive', { count: me.active_listings }) : undefined}
          onPress={() => router.push('/listings')}
        />
        <HubCard icon="home-outline" title={t('myYardSales.title')} onPress={() => router.push('/my-yard-sales')} />
        <HubCard icon="storefront-outline" title={t('stalls.title')} onPress={() => router.push('/stalls')} />
        <HubCard
          icon="storefront"
          title={t('storefront.mine')}
          subtitle={me?.storefront_slug ? t('profile.storefrontPublic') : t('storefront.rowHint')}
          onPress={() => router.push('/my-storefront')}
        />
        <HubCard
          icon="wallet-outline"
          title={t('payouts.title')}
          subtitle={t('payouts.rowHint')}
          onPress={() => router.push('/payouts')}
        />
        <HubCard
          icon="shield-checkmark-outline"
          title={t('verification.title')}
          subtitle={verified ? t('verification.rowVerified') : t('verification.rowHint')}
          onPress={() => router.push('/verification')}
        />

        <Label variant="label" style={styles.section}>
          {t('profile.more')}
        </Label>
        <View style={styles.list}>
          <MoreRow icon="receipt-outline" title={t('orders.title')} onPress={() => router.push('/orders')} />
          <MoreRow icon="bag-handle-outline" title={t('cart.title')} onPress={() => router.push('/cart')} />
          <MoreRow icon="heart-outline" title={t('profile.savedItems')} onPress={() => router.push('/saved')} />
          <MoreRow icon="people-outline" title={t('following.title')} onPress={() => router.push('/following')} />
          <MoreRow icon="calendar-outline" title={t('rsvps.title')} onPress={() => router.push('/rsvps')} />
          <MoreRow icon="grid-outline" title={t('bookings.title')} onPress={() => router.push('/bookings')} />
          <MoreRow
            icon="megaphone-outline"
            title={t('organizer.title')}
            subtitle={organizer ? t('organizer.rowHint') : t('organizer.rowHintApply')}
            onPress={() => router.push('/organizer')}
          />
          <MoreRow icon="card-outline" title={t('profile.payments')} onPress={() => router.push('/payments')} />
          <MoreRow
            icon="notifications-outline"
            title={t('notifications.title')}
            onPress={() => router.push('/notifications')}
            last
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function HubCard({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.cardIcon}>
        <Ionicons name={icon} size={22} color={colors.primaryStrong} />
      </View>
      <View style={styles.cardText}>
        <Label style={styles.cardTitle}>{title}</Label>
        {subtitle ? <Label variant="small">{subtitle}</Label> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
    </Pressable>
  );
}

function MoreRow({
  icon,
  title,
  subtitle,
  onPress,
  last,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  last?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.moreRow, !last && styles.divider, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={colors.primary} />
      <View style={styles.cardText}>
        <Label>{title}</Label>
        {subtitle ? <Label variant="small">{subtitle}</Label> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.inkMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.sm + 4, paddingBottom: Spacing.xl },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end' },
  header: { alignItems: 'center', gap: Spacing.xs, marginTop: -Spacing.lg, marginBottom: Spacing.sm },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm, flexShrink: 1 },
  name: { fontSize: 24, textAlign: 'center', flexShrink: 1 },
  center: { textAlign: 'center' },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
  },
  stat: { flexGrow: 1, flexBasis: 72, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  statValue: { fontSize: 20, fontWeight: '800' },
  card: {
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
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  section: { marginTop: Spacing.md },
  list: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: Spacing.md,
  },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 52, paddingVertical: Spacing.sm },
  divider: { borderBottomWidth: 1, borderBottomColor: c.border },
  guestSettings: { alignSelf: 'stretch', marginTop: Spacing.sm },
}));
