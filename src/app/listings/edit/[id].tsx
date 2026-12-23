import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { ErrorView, LoadingView } from '@/components/common';
import { ItemForm, type ItemFormValues } from '@/components/item-form';
import { Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { confirm } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { listings } from '@/lib/listings';
import type { Item } from '@/lib/types';

/**
 * Edit a listing. Raising the price of a paid listing into a higher band returns
 * `409 band_upgrade_required`: the other edits are saved without the price, then
 * the band upgrade opens a payment for the difference (API-M1.md, PatchItem).
 */
export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const [item, setItem] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItem(await listings.get(id));
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  useEffect(() => {
    let cancelled = false;
    listings.get(id).then(
      (next) => {
        if (!cancelled) setItem(next);
      },
      (e: unknown) => {
        if (!cancelled) setError(errorMessage(t, e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  if (!item) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const save = async (values: ItemFormValues) => {
    const { quantity: _ignored, location, ...fields } = values;
    void _ignored;
    // At a yard sale the location follows the sale: sending it would be `409 at_event`.
    const patch = item.event_id ? fields : { ...fields, location };
    try {
      await listings.update(item.id, patch);
      router.back();
    } catch (e) {
      if (!isApiError(e, 'band_upgrade_required') || patch.price_rwf == null) throw e;
      const newPrice = patch.price_rwf;
      // Structured fields when the API sends them; never parse amounts out of `detail`.
      const body =
        e.amountRwf != null
          ? t('edit.bandUpgradeAmount', { amount: formatRwf(e.amountRwf), price: formatRwf(newPrice) })
          : t('edit.bandUpgradeBody', { price: formatRwf(newPrice) });
      const ok = await confirm(t('edit.bandUpgradeTitle'), body, {
        ok: t('edit.bandUpgradePay'),
        cancel: t('common.cancel'),
      });
      // Save everything except the price first; the new price applies once the upgrade is paid.
      const { price_rwf: _price, ...rest } = patch;
      void _price;
      await listings.update(item.id, rest);
      if (!ok) {
        router.back();
        return;
      }
      const result = await listings.bandUpgrade(item.id, newPrice);
      if (result.payment) {
        router.replace({ pathname: '/payment/[id]', params: { id: result.payment.id } });
      } else {
        router.back();
      }
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ItemForm initial={item} submitLabel={t('edit.save')} locationLocked={!!item.event_id} onSubmit={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md },
});
