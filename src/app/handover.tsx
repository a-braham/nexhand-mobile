import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Notice } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { formatDateTime } from '@/lib/format';
import { ordersApi } from '@/lib/orders';
import { makeStyles, useColors } from '@/lib/theme';

const LENGTH = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

/**
 * Seller: enter the buyer's 6-digit pickup code at handover (`POST /v1/orders/{id}/handover`).
 * Wrong codes say how many tries are left; after 5 the handover is locked for 15 minutes.
 */
export default function HandoverScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { t, locale } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [done, setDone] = useState(false);

  const press = (key: (typeof KEYS)[number]) => {
    if (busy || locked || done) return;
    setError(null);
    if (key === 'del') setCode((c) => c.slice(0, -1));
    else if (key) setCode((c) => (c.length < LENGTH ? c + key : c));
  };

  const submit = async () => {
    if (code.length !== LENGTH) return;
    setBusy(true);
    setError(null);
    try {
      await ordersApi.handover(orderId, code);
      setDone(true);
    } catch (e) {
      setCode('');
      if (isApiError(e, 'wrong_code') && e.triesLeft != null && e.triesLeft > 0) {
        setError(t('handover.wrong', { count: e.triesLeft }));
      } else if (isApiError(e, 'wrong_code') || isApiError(e, 'code_locked')) {
        // tries_left 0 (just locked) or already locked: say until when.
        setLocked(true);
        // `locked_until` should come with the error; if it doesn't, the order has it.
        const lockedUntil =
          e.lockedUntil ??
          (await ordersApi.get(orderId).then((o) => o.handover_locked_until ?? undefined, () => undefined));
        const until = lockedUntil ? formatDateTime(lockedUntil, locale) : null;
        const key = isApiError(e, 'wrong_code') ? 'handover.lockedNow' : 'handover.lockedUntil';
        setError(until ? t(key, { time: until }) : t('error.code_locked'));
      } else {
        setError(errorMessage(t, e));
      }
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <View style={styles.content}>
        <Notice tone="success">
          <Label variant="subtitle">{t('handover.doneTitle')}</Label>
          <Label>{t('handover.doneBody')}</Label>
        </Notice>
        <Button title={t('common.done')} onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={styles.content}>
      <Label variant="muted">{t('handover.hint')}</Label>
      <View style={styles.slots} accessibilityLabel={t('handover.entered', { count: code.length })}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <View key={i} style={[styles.slot, i === code.length && !locked && styles.slotActive]}>
            <Label style={styles.digit}>{code[i] ?? ''}</Label>
          </View>
        ))}
      </View>
      {error ? (
        <Notice tone={locked ? 'danger' : 'warning'}>
          <Label>{error}</Label>
        </Notice>
      ) : null}
      <View style={styles.pad}>
        {KEYS.map((key, i) =>
          key === '' ? (
            <View key={i} style={styles.key} />
          ) : (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={key === 'del' ? t('handover.delete') : key}
              onPress={() => press(key)}
              disabled={locked}
              style={({ pressed }) => [styles.key, styles.keyFace, pressed && styles.pressed, locked && styles.dim]}>
              {key === 'del' ? (
                <Ionicons name="backspace-outline" size={24} color={colors.ink} />
              ) : (
                <Label style={styles.keyText}>{key}</Label>
              )}
            </Pressable>
          )
        )}
      </View>
      <Button
        title={t('handover.submit')}
        onPress={submit}
        loading={busy}
        disabled={code.length !== LENGTH || locked}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: { flex: 1, padding: Spacing.md, gap: Spacing.md, backgroundColor: c.surface },
  slots: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm },
  slot: {
    width: 44,
    height: 56,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.muted,
  },
  slotActive: { borderColor: c.primary, borderWidth: 2 },
  digit: { fontSize: 26, fontWeight: '700' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm, maxWidth: 320, alignSelf: 'center' },
  key: { width: 96, height: 56, alignItems: 'center', justifyContent: 'center' },
  keyFace: { borderRadius: Radius.md, backgroundColor: c.muted },
  keyText: { fontSize: 24, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  dim: { opacity: 0.4 },
}));
