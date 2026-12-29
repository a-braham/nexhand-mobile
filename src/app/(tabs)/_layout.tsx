import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

import { useI18n, type MessageKey } from '@/lib/i18n';
import { useRealtime } from '@/lib/realtime';
import { useColors } from '@/lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Bottom navigation from SPEC.md §4. Orders open from Profile and the Messages header (M2a). */
const TABS: { name: string; title: MessageKey; icon: IconName }[] = [
  { name: 'index', title: 'tabs.discover', icon: 'search' },
  { name: 'map', title: 'tabs.map', icon: 'map-outline' },
  { name: 'sell', title: 'tabs.sell', icon: 'add-circle-outline' },
  { name: 'messages', title: 'tabs.messages', icon: 'chatbubbles-outline' },
  { name: 'profile', title: 'tabs.profile', icon: 'person-circle-outline' },
];

export default function TabsLayout() {
  const colors = useColors();
  const { t } = useI18n();
  const { unreadMessages } = useRealtime();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkMuted,
      }}>
      {TABS.map((tab) => (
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
            tabBarIcon: ({ color, size }) => (
              <Ionicons name={tab.icon} color={typeof color === 'string' ? color : undefined} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
