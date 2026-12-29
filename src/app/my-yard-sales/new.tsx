import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Notice } from '@/components/common';
import { EventForm } from '@/components/event-form';
import { Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usePricing } from '@/lib/catalog';
import { notify } from '@/lib/dialog';
import { attachReason, eventsApi } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { makeStyles } from '@/lib/theme';

/**
 * New yard sale (draft). `items` (comma-separated ids, from the bundle prompt) are attached
 * right after creating it, so any that can't be attached are listed with the reason.
 */
export default function NewYardSaleScreen() {
  const { items } = useLocalSearchParams<{ items?: string }>();
  const styles = useStyles();
  const { t } = useI18n();
  const pricing = usePricing();
  const itemIds = (items ?? '').split(',').filter(Boolean);
  const pass = pricing.data?.yard_sale;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Label variant="muted">{t('yardSale.form.intro')}</Label>
      {itemIds.length ? (
        <Notice tone="success">
          <Label>{t('yardSale.form.prefilled', { count: itemIds.length })}</Label>
        </Notice>
      ) : null}
      <EventForm
        submitLabel={t('yardSale.form.create')}
        footer={
          pass ? (
            <View style={styles.pass}>
              <View style={styles.passRow}>
                <Label>{t('yardSale.passName')}</Label>
                <Label style={styles.passFee}>
                  {pass.pass_fee_rwf > 0 ? formatRwf(pass.pass_fee_rwf) : t('fee.free')}
                </Label>
              </View>
              <Label variant="small">
                {pass.pass_fee_rwf > 0
                  ? t('yardSale.passLine', { amount: formatRwf(pass.pass_fee_rwf), items: pass.max_items })
                  : t('yardSale.passFree', { items: pass.max_items })}
              </Label>
            </View>
          ) : undefined
        }
        onSubmit={async (values) => {
          const event = await eventsApi.create({ type: 'yard_sale', ...values });
          if (itemIds.length) {
            try {
              const result = await eventsApi.attach(event.id, itemIds);
              if (result.failed.length) {
                notify(
                  t('yardSale.attach.someFailed', { count: result.failed.length }),
                  result.failed.map((f) => attachReason(t, f.reason)).join('\n')
                );
              }
            } catch {
              // The sale exists; items can be added from its screen.
            }
          }
          router.replace({ pathname: '/my-yard-sales/[id]', params: { id: event.id } });
        }}
      />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl, backgroundColor: c.canvas, flexGrow: 1 },
  pass: { gap: 4, paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: c.border, marginTop: Spacing.sm },
  passRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  passFee: { fontSize: 20, fontWeight: '800', color: c.primary },
}));
