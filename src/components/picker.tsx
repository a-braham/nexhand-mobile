/** A field that opens a searchable list in a modal (sectors, categories). */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconButton } from '@/components/common';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

export type PickerOption<V> = { value: V; label: string; group?: string };

export function Picker<V extends string | number>({
  label,
  placeholder,
  value,
  options,
  onChange,
  allowClear,
}: {
  label: string;
  placeholder: string;
  value: V | null | undefined;
  options: PickerOption<V>[];
  onChange: (value: V | null) => void;
  allowClear?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const selected = options.find((o) => o.value === value);
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? options.filter(
        (o) => o.label.toLowerCase().includes(needle) || o.group?.toLowerCase().includes(needle)
      )
    : options;

  const choose = (next: V | null) => {
    onChange(next);
    setOpen(false);
    setFilter('');
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
        <Label style={selected ? undefined : styles.placeholder} numberOfLines={1}>
          {selected ? (selected.group ? `${selected.label} · ${selected.group}` : selected.label) : placeholder}
        </Label>
        <Ionicons name="chevron-down" size={18} color={colors.inkMuted} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.modal}>
          <View style={styles.header}>
            <Label variant="subtitle" style={styles.title}>
              {label}
            </Label>
            <IconButton icon="close" label={t('common.close')} onPress={() => setOpen(false)} />
          </View>
          <TextInput
            value={filter}
            onChangeText={setFilter}
            placeholder={t('common.search')}
            placeholderTextColor={colors.inkMuted}
            style={styles.search}
            autoCorrect={false}
          />
          <FlatList
            data={shown}
            keyExtractor={(o) => String(o.value)}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              allowClear && value != null ? (
                <Pressable style={styles.option} onPress={() => choose(null)}>
                  <Label style={styles.clear}>{t('common.any')}</Label>
                </Pressable>
              ) : undefined
            }
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: item.value === value }}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                onPress={() => choose(item.value)}>
                <View style={styles.optionText}>
                  <Label>{item.label}</Label>
                  {item.group ? <Label variant="muted">{item.group}</Label> : null}
                </View>
                {item.value === value ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  field: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  placeholder: { color: c.inkMuted },
  pressed: { opacity: 0.7 },
  modal: { flex: 1, backgroundColor: c.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  title: { flex: 1 },
  search: {
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    minHeight: 44,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
    color: c.ink,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  optionText: { flex: 1, gap: 2 },
  clear: { color: c.primary, fontWeight: '600' },
}));
