/** Bell with the unread notifications count; opens the notifications list. Logged-in only. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Label } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useRealtime } from '@/lib/realtime';

export function NotificationBell({ boxed = false }: { boxed?: boolean }) {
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
      <Ionicons name="notifications-outline" size={22} color={Colors.text} />
      {unreadNotifications > 0 ? <CountBadge count={unreadNotifications} /> : null}
    </Pressable>
  );
}

export function CountBadge({ count }: { count: number }) {
  return (
    <View style={styles.badge}>
      <Label style={styles.badgeText}>{count > 99 ? '99+' : count}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  plain: { padding: 4 },
  boxed: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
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
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: Colors.white, fontSize: 11, fontWeight: '700' },
});
