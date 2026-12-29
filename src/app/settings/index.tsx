import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Avatar, type IconName } from '@/components/common';
import { VerifiedBadge } from '@/components/reputation';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { LOCALES, useI18n } from '@/lib/i18n';
import { formatPhone } from '@/lib/phone';
import { makeStyles, useColors, useTheme } from '@/lib/theme';

/**
 * Settings (`Mobile · Settings`, D2): preferences only — language, appearance, notifications, blocked members,
 * plus links to the account pages that exist. Guests get language and appearance.
 */
export default function SettingsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, locale } = useI18n();
  const { user, logOut } = useAuth();
  const { preference } = useTheme();
  const [loggingOut, setLoggingOut] = useState(false);
  const verified = !!user?.roles.includes('verified_seller');
  const version = Constants.expoConfig?.version ?? '';

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      {user ? (
        <View style={styles.header}>
          <Avatar uri={user.avatar_url} name={user.name} size={64} />
          <View style={styles.headerText}>
            <View style={styles.nameRow}>
              <Label style={styles.name} numberOfLines={2}>
                {user.name || formatPhone(user.phone)}
              </Label>
              {verified ? <VerifiedBadge /> : null}
            </View>
            <Label variant="small">{formatPhone(user.phone)}</Label>
          </View>
          <Button variant="soft" title={t('settings.editProfile')} onPress={() => router.push('/settings/profile')} />
        </View>
      ) : null}

      <View>
        {user ? (
          <>
            <Row
              icon="shield-checkmark-outline"
              title={t('verification.title')}
              value={verified ? t('settings.verified') : undefined}
              valueTone="success"
              onPress={() => router.push('/verification')}
            />
            <Row icon="wallet-outline" title={t('settings.payoutNumber')} onPress={() => router.push('/payouts')} />
            <Row
              icon="notifications-outline"
              title={t('settings.notifications')}
              onPress={() => router.push('/settings/notifications')}
            />
          </>
        ) : null}
        <Row
          icon="globe-outline"
          title={t('settings.language')}
          value={LOCALES.find((l) => l.value === locale)?.label}
          valueTone="pill"
          onPress={() => router.push('/settings/theme')}
        />
        <Row
          icon="sunny-outline"
          title={t('settings.appearance')}
          value={t(`settings.theme.${preference}`)}
          valueTone="pill"
          onPress={() => router.push('/settings/theme')}
        />
        {user ? <Row icon="ban-outline" title={t('blocked.title')} onPress={() => router.push('/blocked')} /> : null}
        <Row icon="information-circle-outline" title={t('settings.terms')} onPress={() => router.push('/prohibited')} />
        <Row icon="shield-outline" title={t('protection.title')} onPress={() => router.push('/protection')} />
        {user ? (
          <Pressable
            accessibilityRole="button"
            disabled={loggingOut}
            onPress={async () => {
              setLoggingOut(true);
              await logOut();
              router.back();
            }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Ionicons name="log-out-outline" size={22} color={colors.danger} />
            <Label style={[styles.rowTitle, styles.danger]}>{t('settings.signOut')}</Label>
          </Pressable>
        ) : null}
      </View>

      {version ? (
        <Label variant="small" style={styles.version}>
          {t('settings.version', { v: version })}
        </Label>
      ) : null}
    </ScrollView>
  );
}

function Row({
  icon,
  title,
  value,
  valueTone,
  onPress,
}: {
  icon: IconName;
  title: string;
  value?: string;
  valueTone?: 'success' | 'pill';
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Ionicons name={icon} size={22} color={colors.ink} />
      <Label style={styles.rowTitle}>{title}</Label>
      {value ? (
        valueTone === 'success' ? (
          <View style={styles.success}>
            <Label style={styles.successText}>{value}</Label>
          </View>
        ) : (
          <View style={styles.pill}>
            <Label style={styles.pillText} numberOfLines={1}>
              {value}
            </Label>
            <Ionicons name="chevron-down" size={14} color={colors.inkMuted} />
          </View>
        )
      ) : null}
      {valueTone === 'pill' ? null : <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  headerText: { flex: 1, minWidth: 140, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 19, fontWeight: '800', flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 58,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  pressed: { opacity: 0.6 },
  rowTitle: { flex: 1, fontSize: 16 },
  danger: { color: c.danger },
  success: { backgroundColor: c.successSoft, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  successText: { color: c.success, fontSize: 12, fontWeight: '700' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: c.surface,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 170,
  },
  pillText: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  version: { textAlign: 'center', marginTop: Spacing.lg },
}));
