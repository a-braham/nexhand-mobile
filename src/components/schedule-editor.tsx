/**
 * Yard sale schedule editor: 1–3 sessions (v1), each a date and a start and end time in Kigali
 * time. Plain text fields so it works the same on phones and web; quick chips fill the date.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Chip, ChipRow, IconButton } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { formatKigaliDay, kigaliDateFromToday, kigaliToIso, MAX_SESSIONS, type SessionDraft } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

export function ScheduleEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: SessionDraft[];
  onChange: (next: SessionDraft[]) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();

  const update = (index: number, changes: Partial<SessionDraft>) =>
    onChange(value.map((row, i) => (i === index ? { ...row, ...changes } : row)));

  const add = () => {
    const last = value[value.length - 1];
    // Next day, same hours, as a starting point.
    let date = kigaliDateFromToday(1);
    if (last) {
      const iso = kigaliToIso(last.date, '12:00');
      if (iso) {
        const next = new Date(new Date(iso).getTime() + 24 * 3600 * 1000);
        date = new Date(next.getTime() + 2 * 3600 * 1000).toISOString().slice(0, 10);
      }
    }
    onChange([...value, { date, start: last?.start ?? '08:00', end: last?.end ?? '17:00' }]);
  };

  const quickDates = [0, 1, 2, 3, 4, 5, 6].map((d) => kigaliDateFromToday(d));

  return (
    <View style={styles.wrap}>
      {value.map((row, index) => {
        const iso = kigaliToIso(row.date, '12:00');
        return (
          <View key={index} style={styles.session}>
            <View style={styles.head}>
              <Label style={styles.bold}>{t('yardSale.schedule.session', { n: index + 1 })}</Label>
              {iso ? <Label variant="muted">{formatKigaliDay(t, iso)}</Label> : null}
              <View style={styles.fill} />
              {value.length > 1 && !disabled ? (
                <IconButton
                  icon="trash-outline"
                  label={t('yardSale.schedule.remove')}
                  color={colors.danger}
                  onPress={() => onChange(value.filter((_, i) => i !== index))}
                />
              ) : null}
            </View>
            <Label variant="label">{t('yardSale.schedule.date')}</Label>
            <Input
              value={row.date}
              onChangeText={(date) => update(index, { date })}
              placeholder="2026-12-26"
              editable={!disabled}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('yardSale.schedule.date')}
            />
            {!disabled ? (
              <ChipRow>
                {quickDates.map((date) => {
                  const day = kigaliToIso(date, '12:00');
                  return day ? (
                    <Chip
                      key={date}
                      label={formatKigaliDay(t, day)}
                      selected={row.date === date}
                      onPress={() => update(index, { date })}
                    />
                  ) : null;
                })}
              </ChipRow>
            ) : null}
            <View style={styles.times}>
              <View style={styles.fill}>
                <Label variant="label">{t('yardSale.schedule.start')}</Label>
                <Input
                  value={row.start}
                  onChangeText={(start) => update(index, { start })}
                  placeholder="08:00"
                  editable={!disabled}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel={t('yardSale.schedule.start')}
                />
              </View>
              <Ionicons name="arrow-forward" size={18} color={colors.inkMuted} style={styles.arrow} />
              <View style={styles.fill}>
                <Label variant="label">{t('yardSale.schedule.end')}</Label>
                <Input
                  value={row.end}
                  onChangeText={(end) => update(index, { end })}
                  placeholder="17:00"
                  editable={!disabled}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel={t('yardSale.schedule.end')}
                />
              </View>
            </View>
          </View>
        );
      })}
      {value.length < MAX_SESSIONS && !disabled ? (
        <Button variant="secondary" title={t('yardSale.schedule.add')} onPress={add} />
      ) : null}
      <Label variant="muted">{t('yardSale.schedule.hint', { max: MAX_SESSIONS })}</Label>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: Spacing.sm },
  session: { gap: Spacing.xs, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: c.border },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bold: { fontWeight: '600' },
  fill: { flex: 1 },
  times: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
  arrow: { marginBottom: 14 },
}));
