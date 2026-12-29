import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, Label } from '@/components/ui';
import { DarkColors, LightColors, Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { LOCALES, useI18n } from '@/lib/i18n';
import { makeStyles, THEME_PREFERENCES, type ThemePreference, useColors, useTheme } from '@/lib/theme';
import type { Locale } from '@/lib/types';

/**
 * Appearance + language sheet (`Mobile · Theme Picker`). Light / Dark / System (D7): members' choice is saved
 * with `PATCH /v1/me { theme }`, guests' on the device. Language is saved with `PATCH /v1/me { locale }`.
 */
export default function ThemePickerSheet() {
  const styles = useStyles();
  const colors = useColors();
  const { t, locale, setLocale } = useI18n();
  const { user, updateMe } = useAuth();
  const { preference, setPreference } = useTheme();
  const [error, setError] = useState<string | null>(null);

  const chooseTheme = async (next: ThemePreference) => {
    setError(null);
    try {
      await setPreference(next);
    } catch (e) {
      setError(t('settings.themeSaveFailed', { reason: errorMessage(t, e) }));
    }
  };

  const chooseLocale = async (next: Locale) => {
    setError(null);
    const previous = locale;
    setLocale(next);
    if (!user) return;
    try {
      await updateMe({ locale: next });
    } catch (e) {
      setLocale(previous);
      setError(errorMessage(t, e));
    }
  };

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <Label variant="title" style={styles.title}>
        {t('settings.appearance')}
      </Label>
      <Label variant="muted">{t('settings.appearanceHint')}</Label>
      <View style={styles.cards} accessibilityRole="radiogroup">
        {THEME_PREFERENCES.map((value) => {
          const selected = value === preference;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => chooseTheme(value)}
              style={[styles.card, selected && styles.cardSelected]}>
              <Preview kind={value} />
              <Label style={styles.cardLabel} numberOfLines={2}>
                {t(`settings.theme.${value}`)}
              </Label>
            </Pressable>
          );
        })}
      </View>

      <Label variant="label">{t('settings.language')}</Label>
      <View style={styles.radios} accessibilityRole="radiogroup">
        {LOCALES.map((option) => {
          const selected = option.value === locale;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => chooseLocale(option.value)}
              style={[styles.radio, selected && styles.cardSelected]}>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={24}
                color={selected ? colors.primary : colors.inkMuted}
              />
              <Label style={styles.radioLabel}>{option.label}</Label>
            </Pressable>
          );
        })}
      </View>
      <Label variant="small">{t('settings.languageHint')}</Label>

      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('common.done')} onPress={() => router.back()} />
    </ScrollView>
  );
}

/** A tiny drawing of the app in that theme (System: half light, half dark). */
function Preview({ kind }: { kind: ThemePreference }) {
  const styles = useStyles();
  const half = (c: ThemeColors) => (
    <View style={[styles.previewHalf, { backgroundColor: c.canvas }]}>
      <View style={[styles.previewBar, { backgroundColor: c.primary }]} />
      <View style={[styles.previewBlock, { backgroundColor: c.surface }]} />
      <View style={[styles.previewBlock, { backgroundColor: c.surface }]} />
    </View>
  );
  return (
    <View style={styles.preview}>
      {kind === 'dark' ? half(DarkColors) : half(LightColors)}
      {kind === 'system' ? <View style={styles.previewRight}>{half(DarkColors)}</View> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { backgroundColor: c.surface },
  content: { padding: Spacing.md, paddingTop: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  title: { fontSize: 24 },
  cards: { flexDirection: 'row', gap: Spacing.sm },
  card: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    padding: Spacing.sm,
    gap: Spacing.sm,
    alignItems: 'center',
  },
  cardSelected: { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primarySoft },
  cardLabel: { fontWeight: '700', fontSize: 15, textAlign: 'center' },
  preview: { alignSelf: 'stretch', height: 96, borderRadius: Radius.md, overflow: 'hidden', flexDirection: 'row' },
  previewHalf: { flex: 1, padding: 8, gap: 6 },
  previewRight: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '45%', overflow: 'hidden' },
  previewBar: { height: 7, width: '60%', borderRadius: 4 },
  previewBlock: { height: 22, borderRadius: 4 },
  radios: { gap: Spacing.sm },
  radio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
  },
  radioLabel: { fontSize: 16, fontWeight: '700' },
}));
