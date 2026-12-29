import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';

import { useI18n, type MessageKey } from '@/lib/i18n';
import { useRealtime } from '@/lib/realtime';
import { makeStyles, useColors } from '@/lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Bottom navigation (D1, `Mobile · Discover · Default`): Discover · Map · (+) · Orders & Chat · Profile.
 * The (+) is the yellow accent button; it opens the Sell menu sheet instead of switching tabs.
 * Cart and notifications live in the Discover header.
 */
const TABS: { name: string; title: MessageKey; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'tabs.discover', icon: 'compass-outline', iconActive: 'compass' },
  { name: 'map', title: 'tabs.map', icon: 'map-outline', iconActive: 'map' },
  { name: 'sell', title: 'tabs.sell', icon: 'add', iconActive: 'add' },
  { name: 'messages', title: 'tabs.orders', icon: 'chatbubble-outline', iconActive: 'chatbubble' },
  { name: 'profile', title: 'tabs.profile', icon: 'person-outline', iconActive: 'person' },
];

export default function TabsLayout() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  const { unreadMessages } = useRealtime();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onAccent, fontWeight: '800' },
      }}>
      {TABS.map((tab) =>
        tab.name === 'sell' ? (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: t(tab.title),
              tabBarLabel: () => null,
              tabBarButton: () => (
                <View style={styles.sellSlot}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('sellMenu.open')}
                    onPress={() => router.push('/sell-menu')}
                    style={({ pressed }) => [styles.sell, pressed && styles.pressed]}>
                    <Ionicons name="add" size={30} color={colors.onAccent} />
                  </Pressable>
                </View>
              ),
            }}
          />
        ) : (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: t(tab.title),
              tabBarBadge:
                tab.name === 'messages' && unreadMessages > 0
                  ? unreadMessages > 99
                    ? '99+'
                    : unreadMessages
                  : undefined,
              tabBarIcon: ({ color, size, focused }) => (
                <Ionicons
                  name={focused ? tab.iconActive : tab.icon}
                  color={typeof color === 'string' ? color : undefined}
                  size={size}
                />
              ),
            }}
          />
        )
      )}
    </Tabs>
  );
}

const useStyles = makeStyles((c) => ({
  sellSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sell: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.ink,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  pressed: { opacity: 0.85 },
}));
