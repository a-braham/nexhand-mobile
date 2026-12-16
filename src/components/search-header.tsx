/** Search bar + filters button, bound to the shared browse state. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { NotificationBell } from '@/components/notification-bell';
import { CartButton } from '@/components/order-bits';
import { Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { useI18n } from '@/lib/i18n';
import { countFilters } from '@/lib/search';

export function SearchHeader({ placeholder, bell = false }: { placeholder: string; bell?: boolean }) {
  const { t } = useI18n();
  const { q, setQ, filters } = useBrowse();
  const count = countFilters(filters);

  return (
    <View style={styles.bar}>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={Colors.textSecondary} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={placeholder}
          placeholderTextColor={Colors.textSecondary}
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={placeholder}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} accessibilityLabel={t('common.clear')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('filters.title')}
        onPress={() => router.push('/filters')}
        style={({ pressed }) => [styles.filterButton, pressed && styles.pressed]}>
        <Ionicons name="options-outline" size={22} color={Colors.text} />
        {count > 0 ? (
          <View style={styles.count}>
            <Label style={styles.countText}>{count}</Label>
          </View>
        ) : null}
      </Pressable>
      {bell ? <CartButton boxed /> : null}
      {bell ? <NotificationBell boxed /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    backgroundColor: Colors.background,
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    minHeight: 44,
  },
  input: { flex: 1, fontSize: 16, color: Colors.text, paddingVertical: Spacing.sm },
  filterButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  count: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  countText: { color: Colors.white, fontSize: 11, fontWeight: '700' },
});
