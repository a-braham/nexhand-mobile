/** Bell with the unread notifications count; opens the notifications list. Logged-in only. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Label } from '@/components/ui';
import { Radius } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useRealtime } from '@/lib/realtime';
import { makeStyles, useColors } from '@/lib/theme';

export function NotificationBell({ boxed = false }: { boxed?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const { user } = useAuth();
  const { unreadNotifications } = useRealtime();
  const { t } = useI18n();
  if (!user) return null;
  const label =
    unreadNotifications > 0
      ? t('notifications.bellUnread', { count: unreadNotifications })
      : t('notifications.title');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push('/notifications')}
      hitSlop={6}
      style={({ pressed }) => [boxed ? styles.boxed : styles.plain, pressed && styles.pressed]}>
      <Ionicons name="notifications-outline" size={22} color={colors.ink} />
      {unreadNotifications > 0 ? <CountBadge count={unreadNotifications} /> : null}
    </Pressable>
  );
}

export function CountBadge({ count }: { count: number }) {
  const styles = useStyles();
  return (
    <View style={styles.badge}>
      <Label style={styles.badgeText}>{count > 99 ? '99+' : count}</Label>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  plain: { padding: 4 },
  boxed: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: c.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: c.onPrimary, fontSize: 11, fontWeight: '700' },
}));
