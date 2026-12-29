import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { IconName } from '@/components/common';
import { Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usePricing } from '@/lib/catalog';
import { formatRwf } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { useColors } from '@/lib/theme';

const STEPS: { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'card-outline', title: 'protection.step1Title', body: 'protection.step1Body' },
  { icon: 'lock-closed-outline', title: 'protection.step2Title', body: 'protection.step2Body' },
  { icon: 'key-outline', title: 'protection.step3Title', body: 'protection.step3Body' },
  { icon: 'shield-checkmark-outline', title: 'protection.step4Title', body: 'protection.step4Body' },
];

/** How Buyer Protection works (SPEC §5.2), with the current fee and timings from GET /v1/pricing. */
export default function ProtectionScreen() {
  const colors = useColors();
  const { t } = useI18n();
  const pricing = usePricing();
  const p = pricing.data?.protection;
  const o = pricing.data?.orders;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Label>{t('protection.intro')}</Label>
      {STEPS.map((step) => (
        <View key={step.title} style={styles.step}>
          <Ionicons name={step.icon} size={24} color={colors.primary} />
          <View style={styles.fill}>
            <Label style={styles.bold}>{t(step.title)}</Label>
            <Label variant="muted">
              {t(step.body, {
                hold: o?.hold_minutes ?? 15,
                handover: o?.handover_hours ?? 72,
                confirm: o?.confirm_hours ?? 48,
              })}
            </Label>
          </View>
        </View>
      ))}
      {p ? (
        <Label variant="muted">
          {t('protection.feeRule', {
            percent: p.percent_bps / 100,
            min: formatRwf(p.min_rwf),
            cap: formatRwf(p.cap_rwf),
          })}
        </Label>
      ) : null}
      <Label variant="muted">{t('protection.without')}</Label>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md },
  step: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  fill: { flex: 1, gap: 2 },
  bold: { fontWeight: '600' },
});
