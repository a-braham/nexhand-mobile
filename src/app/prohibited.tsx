import { ScrollView, StyleSheet, View } from 'react-native';

import { Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';

/** Full prohibited-items list (SPEC.md §2.2). */
const GROUPS = [
  'weapons',
  'drugs',
  'alcohol',
  'living',
  'food',
  'personal',
  'counterfeit',
  'stolen',
  'financial',
  'regulated',
  'vehicles',
  'services',
  'adult',
] as const;

export default function ProhibitedScreen() {
  const { t } = useI18n();
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Label variant="muted">{t('prohibited.intro')}</Label>
      {GROUPS.map((group) => (
        <View key={group} style={styles.group}>
          <Label variant="subtitle">{t(`prohibited.${group}.title`)}</Label>
          <Label>{t(`prohibited.${group}.body`)}</Label>
        </View>
      ))}
      <Label variant="muted">{t('prohibited.enforcement')}</Label>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md },
  group: { gap: Spacing.xs },
});
