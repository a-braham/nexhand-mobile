import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Chip, ChipRow } from '@/components/common';
import { Picker } from '@/components/picker';
import { Button, Input, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useBrowse } from '@/lib/browse';
import { useSectors } from '@/lib/catalog';
import { errorMessage } from '@/lib/errors';
import { formatRwf, parseRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { currentPosition, LocationDeniedError } from '@/lib/location';
import { EMPTY_FILTERS, type ItemFilters, type SortKey } from '@/lib/search';
import { ITEM_CONDITIONS } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const RADII = [1000, 3000, 5000, 10000];
const SORTS: SortKey[] = ['recommended', 'price_asc', 'price_desc', 'nearest'];

/** Filters sheet (presented as a modal): price, condition, sector, near me, sort. */
export default function FiltersScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const { filters, setFilters } = useBrowse();
  const sectors = useSectors();
  const [draft, setDraft] = useState<ItemFilters>(filters);
  const [minText, setMinText] = useState(filters.priceMin != null ? String(filters.priceMin) : '');
  const [maxText, setMaxText] = useState(filters.priceMax != null ? String(filters.priceMax) : '');
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (changes: Partial<ItemFilters>) => setDraft((d) => ({ ...d, ...changes }));

  const toggleNearMe = async (on: boolean) => {
    setError(null);
    if (!on) {
      update({ nearMe: null, sort: draft.sort === 'nearest' ? 'recommended' : draft.sort });
      return;
    }
    setLocating(true);
    try {
      const here = await currentPosition();
      update({ nearMe: { ...here, radiusM: draft.nearMe?.radiusM ?? 3000 }, sort: 'nearest' });
    } catch (e) {
      setError(e instanceof LocationDeniedError ? t('location.denied') : errorMessage(t, e));
    } finally {
      setLocating(false);
    }
  };

  const apply = () => {
    let priceMin = minText ? parseRwf(minText) : null;
    let priceMax = maxText ? parseRwf(maxText) : null;
    if (priceMin !== null && priceMax !== null && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];
    setFilters({ ...draft, priceMin, priceMax });
    router.back();
  };

  const clear = () => {
    setDraft(EMPTY_FILTERS);
    setMinText('');
    setMaxText('');
  };

  return (
    <View style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Label variant="label">{t('filters.sort')}</Label>
        <ChipRow>
          {SORTS.filter((s) => s !== 'nearest' || draft.nearMe).map((sort) => (
            <Chip
              key={sort}
              label={t(`sort.${sort}`)}
              selected={(draft.sort ?? 'recommended') === sort}
              onPress={() => update({ sort })}
            />
          ))}
        </ChipRow>

        <Label variant="label">{t('filters.price')}</Label>
        <View style={styles.row}>
          <Input
            style={styles.half}
            value={minText}
            onChangeText={setMinText}
            placeholder={t('filters.priceMin')}
            keyboardType="number-pad"
            accessibilityLabel={t('filters.priceMin')}
          />
          <Input
            style={styles.half}
            value={maxText}
            onChangeText={setMaxText}
            placeholder={t('filters.priceMax')}
            keyboardType="number-pad"
            accessibilityLabel={t('filters.priceMax')}
          />
        </View>
        <ChipRow>
          {[
            [null, 10000],
            [10000, 50000],
            [50000, 200000],
            [200000, null],
          ].map(([min, max]) => (
            <Chip
              key={`${min}-${max}`}
              label={
                min === null
                  ? t('filters.under', { amount: formatRwf(max ?? 0) })
                  : max === null
                    ? t('filters.over', { amount: formatRwf(min) })
                    : `${formatRwf(min)} – ${formatRwf(max)}`
              }
              onPress={() => {
                setMinText(min === null ? '' : String(min));
                setMaxText(max === null ? '' : String(max));
              }}
            />
          ))}
        </ChipRow>

        <Label variant="label">{t('filters.condition')}</Label>
        <ChipRow>
          {ITEM_CONDITIONS.map((condition) => {
            const selected = draft.conditions?.includes(condition) ?? false;
            return (
              <Chip
                key={condition}
                label={t(`condition.${condition}`)}
                selected={selected}
                onPress={() =>
                  update({
                    conditions: selected
                      ? (draft.conditions ?? []).filter((c) => c !== condition)
                      : [...(draft.conditions ?? []), condition],
                  })
                }
              />
            );
          })}
        </ChipRow>

        <Label variant="label">{t('filters.sector')}</Label>
        <Picker
          label={t('filters.sector')}
          placeholder={t('filters.anySector')}
          value={draft.sector ?? null}
          allowClear
          options={(sectors.data ?? []).map((s) => ({ value: s.name, label: s.name, group: s.district }))}
          onChange={(sector) => update({ sector })}
        />

        <View style={styles.switchRow}>
          <Label>{t('filters.negotiableOnly')}</Label>
          <Switch
            value={!!draft.negotiable}
            onValueChange={(negotiable) => update({ negotiable })}
            trackColor={{ true: colors.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <View style={styles.fill}>
            <Label>{t('filters.nearMe')}</Label>
            {locating ? <Label variant="muted">{t('location.locating')}</Label> : null}
          </View>
          <Switch
            value={!!draft.nearMe}
            onValueChange={toggleNearMe}
            disabled={locating}
            trackColor={{ true: colors.primary }}
          />
        </View>
        {draft.nearMe ? (
          <ChipRow>
            {RADII.map((radiusM) => (
              <Chip
                key={radiusM}
                label={t('filters.withinKm', { km: radiusM / 1000 })}
                selected={draft.nearMe?.radiusM === radiusM}
                onPress={() => draft.nearMe && update({ nearMe: { ...draft.nearMe, radiusM } })}
              />
            ))}
          </ChipRow>
        ) : null}
        {error ? <Label variant="error">{error}</Label> : null}
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.fill}>
          <Button variant="secondary" title={t('filters.clear')} onPress={clear} />
        </View>
        <View style={styles.fill}>
          <Button title={t('filters.apply')} onPress={apply} />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md },
  row: { flexDirection: 'row', gap: Spacing.sm },
  half: { flex: 1, minWidth: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  footer: {
    flexDirection: 'row',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
}));
