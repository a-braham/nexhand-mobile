/**
 * Stall labels (D11, API-M6.md §5): a stall shows as "sign · number · type". The vendor edits the trader's
 * sign, the market's organizer edits the stall number (`PATCH /v1/stalls/{id}`; null clears).
 */
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, stallsApi } from '@/lib/markets';
import { makeStyles } from '@/lib/theme';
import type { Stall } from '@/lib/types';

type Field = 'sign_name' | 'number';

const LIMITS: Record<Field, number> = { sign_name: 40, number: 12 };

/** Client-side check matching the API (sign 1–40 characters; number 1–12 of letters, digits, `-`, `/`, spaces). */
function problem(field: Field, value: string): 'length' | 'chars' | null {
  if (value.length > LIMITS[field]) return 'length';
  // ASCII punctuation other than '-' and '/' (the API also accepts letters and digits in any script).
  if (field === 'number' && /[!-,.:-@[-`{-~]/.test(value)) return 'chars';
  return null;
}

export function StallFieldEditor({
  stall,
  field,
  onSaved,
  compact = false,
}: {
  stall: Pick<Stall, 'id' | 'sign_name' | 'number'>;
  field: Field;
  onSaved: (stall: Stall) => void;
  compact?: boolean;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  const current = (field === 'sign_name' ? stall.sign_name : stall.number) ?? '';
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prefix = field === 'sign_name' ? 'stallLabel.sign' : 'stallLabel.number';

  const save = async (next: string | null) => {
    setError(null);
    const clean = next?.trim().replace(/\s+/g, ' ') ?? null;
    if (clean !== null) {
      if (!clean) return save(null);
      const p = problem(field, clean);
      if (p) {
        setError(t(p === 'length' ? 'stallLabel.err.length' : 'stallLabel.err.chars', { max: LIMITS[field] }));
        return;
      }
    }
    setBusy(true);
    try {
      const updated = await stallsApi.patch(stall.id, { [field]: clean });
      onSaved(updated);
      setEditing(false);
      setValue((field === 'sign_name' ? updated.sign_name : updated.number) ?? '');
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <View style={[styles.row, compact && styles.rowCompact]}>
        <View style={styles.text}>
          <Label variant="small">{t(`${prefix}.label` as 'stallLabel.sign.label')}</Label>
          <Label style={current ? styles.value : styles.placeholder}>
            {current || t(`${prefix}.none` as 'stallLabel.sign.none')}
          </Label>
        </View>
        <Button
          variant="soft"
          title={current ? t('stallLabel.edit') : t(`${prefix}.add` as 'stallLabel.sign.add')}
          onPress={() => {
            setValue(current);
            setEditing(true);
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <Label variant="label">{t(`${prefix}.label` as 'stallLabel.sign.label')}</Label>
      <Input
        value={value}
        onChangeText={setValue}
        maxLength={LIMITS[field] + 10}
        autoFocus
        autoCapitalize={field === 'number' ? 'characters' : 'words'}
        placeholder={t(`${prefix}.placeholder` as 'stallLabel.sign.placeholder')}
        accessibilityLabel={t(`${prefix}.label` as 'stallLabel.sign.label')}
      />
      <Label variant="small">{t(`${prefix}.hint` as 'stallLabel.sign.hint')}</Label>
      {error ? <Label variant="error">{error}</Label> : null}
      <View style={styles.buttons}>
        <Button title={t('profile.save')} onPress={() => save(value)} loading={busy} style={styles.grow} />
        {current ? (
          <Button variant="outline" title={t('stallLabel.clear')} onPress={() => save(null)} disabled={busy} />
        ) : null}
        <Button variant="link" title={t('common.cancel')} onPress={() => setEditing(false)} disabled={busy} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  rowCompact: { padding: 0, borderWidth: 0, backgroundColor: 'transparent' },
  text: { flex: 1, minWidth: 140, gap: 2 },
  value: { fontWeight: '700' },
  placeholder: { color: c.inkMuted },
  form: {
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center' },
  grow: { flexGrow: 1 },
}));
