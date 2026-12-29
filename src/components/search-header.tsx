/** Search field with the filters button inside it (`Mobile · Discover · Default`), bound to the browse state. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, type StyleProp, TextInput, View, type ViewStyle } from 'react-native';

import { CountBadge } from '@/components/common';
import { Radius, Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { useI18n } from '@/lib/i18n';
import { countFilters } from '@/lib/search';
import { makeStyles, useColors } from '@/lib/theme';

export function SearchField({
  placeholder,
  floating = false,
  style,
}: {
  placeholder: string;
  /** Over the map: a soft shadow instead of the hairline. */
  floating?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const { q, setQ, filters } = useBrowse();
  const count = countFilters(filters);

  return (
    <View style={[styles.search, floating && styles.floating, style]}>
      <Ionicons name="search" size={20} color={colors.inkMuted} />
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={placeholder}
        placeholderTextColor={colors.inkMuted}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={placeholder}
      />
      {q ? (
        <Pressable onPress={() => setQ('')} accessibilityLabel={t('common.clear')} hitSlop={10}>
          <Ionicons name="close-circle" size={20} color={colors.inkMuted} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? t('discover.filtersCount', { count }) : t('filters.title')}
        onPress={() => router.push('/filters')}
        hitSlop={4}
        style={({ pressed }) => [styles.filterButton, pressed && styles.pressed]}>
        <Ionicons name="options-outline" size={20} color={colors.primaryStrong} />
        <CountBadge count={count} />
      </Pressable>
    </View>
  );
}

/** The search field as a padded bar (category pages, map). */
export function SearchHeader({ placeholder }: { placeholder: string }) {
  const styles = useStyles();
  return (
    <View style={styles.bar}>
      <SearchField placeholder={placeholder} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bar: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
    backgroundColor: c.canvas,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingLeft: Spacing.md,
    paddingRight: 6,
    minHeight: 52,
  },
  floating: {
    borderWidth: 0,
    shadowColor: c.ink,
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  input: { flex: 1, fontSize: 16, color: c.ink, paddingVertical: Spacing.sm },
  filterButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
}));
