import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { Notice } from '@/components/common';
import { HeaderTitle } from '@/components/order-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useNow } from '@/lib/clock';
import { errorMessage } from '@/lib/errors';
import { formatRwf, formatTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { ordersApi } from '@/lib/orders';
import type { Order } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const LENGTH = 6;

/**
 * Seller: enter the buyer's 6-digit pickup code at handover (`POST /v1/orders/{id}/handover`).
 * One labelled number input (system keypad, paste and SMS autofill work) drawn as six boxes. Wrong codes
 * say how many tries are left; too many lock the handover until `locked_until`.
 *
 * Scanning the buyer's QR (frame `Order · Seller scans QR`) isn't built: orders have no QR payload in the
 * API and the only scanner is organizer check-in.
 */
export default function HandoverScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { t } = useI18n();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const now = useNow(!!lockedUntil, 5_000);

  useEffect(() => {
    let cancelled = false;
    ordersApi.get(orderId).then(
      (next) => {
        if (cancelled) return;
        setOrder(next);
        if (next.handover_locked_until && new Date(next.handover_locked_until).getTime() > Date.now()) {
          setLockedUntil(next.handover_locked_until);
        }
      },
      () => undefined // The code can still be entered; the header just lacks the item and amount.
    );
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const locked = !!lockedUntil && new Date(lockedUntil).getTime() > now;
  const buyerName = order?.buyer.name || t('chat.someone');

  const submit = async () => {
    if (code.length !== LENGTH || locked) return;
    setBusy(true);
    setError(null);
    try {
      await ordersApi.handover(orderId, code);
      setDone(true);
    } catch (e) {
      setCode('');
      if (isApiError(e, 'wrong_code') && e.triesLeft != null && e.triesLeft > 0) {
        setError(t('handover.wrongCode', { count: e.triesLeft }));
      } else if (isApiError(e, 'wrong_code') || isApiError(e, 'code_locked')) {
        // tries_left 0 (just locked) or already locked: say until when. The order has it if the error doesn't.
        const until =
          e.lockedUntil ??
          (await ordersApi.get(orderId).then((o) => o.handover_locked_until ?? undefined, () => undefined));
        setLockedUntil(until ?? new Date(Date.now() + 60_000).toISOString());
        setError(null);
      } else {
        setError(errorMessage(t, e));
      }
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <Stack.Screen
      options={{
        headerTitle: () => (
          <HeaderTitle
            title={order?.items[0]?.title ?? t('handover.title')}
            subtitle={order ? t('handover.sellingTo', { name: buyerName }) : undefined}
          />
        ),
      }}
    />
  );

  if (done) {
    return (
      <View style={styles.fill}>
        {header}
        <View style={styles.content}>
          <View style={styles.doneHero}>
            <View style={styles.doneCircle}>
              <Ionicons name="checkmark" size={44} color={colors.success} />
            </View>
            <Label variant="title" style={styles.center}>
              {t('handover.doneTitle')}
            </Label>
            <Label variant="muted" style={styles.center}>
              {t('handover.doneBody')}
            </Label>
          </View>
          <Button title={t('common.done')} onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {header}
      {order ? (
        <View style={styles.receive}>
          <Ionicons name="wallet-outline" size={24} color={colors.success} />
          <View style={styles.flex}>
            <Label variant="small">{t('handover.youReceive')}</Label>
            <Label style={styles.receiveAmount}>{formatRwf(order.price_rwf)}</Label>
          </View>
        </View>
      ) : null}

      <Label variant="subtitle" style={styles.heading}>
        {order ? t('handover.enterNamed', { name: buyerName }) : t('handover.enter')}
      </Label>
      <Label variant="small">{t('handover.askFor', { name: buyerName })}</Label>

      <Label style={styles.fieldLabel}>
        {t('handover.codeLabel')}
      </Label>
      <Pressable
        onPress={() => input.current?.focus()}
        disabled={locked}
        accessible={false}
        style={styles.boxes}>
        {Array.from({ length: LENGTH }, (_, i) => {
          const active = !locked && i === code.length;
          const filled = i < code.length;
          return (
            <View key={i} style={[styles.box, filled && styles.boxFilled, active && styles.boxActive, locked && styles.boxLocked]}>
              <Label style={styles.digit}>{code[i] ?? ''}</Label>
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={code}
          onChangeText={(text) => {
            setError(null);
            setCode(text.replace(/\D/g, '').slice(0, LENGTH));
          }}
          onSubmitEditing={submit}
          editable={!locked && !busy}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={LENGTH}
          autoFocus
          caretHidden
          accessibilityLabel={`${t('handover.codeLabel')}. ${t('handover.entered', { count: code.length })}`}
          style={styles.hiddenInput}
        />
      </Pressable>

      {error ? (
        <Notice tone="danger">
          <Label style={styles.noticeText}>{error}</Label>
        </Notice>
      ) : null}
      {locked && lockedUntil ? (
        <View style={styles.lockedRow}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.warning} />
          <Label style={styles.lockedText}>
            {t('handover.lockedShort', { time: formatTime(lockedUntil), name: buyerName })}
          </Label>
        </View>
      ) : null}

      <Button title={t('handover.release')} onPress={submit} loading={busy} disabled={code.length !== LENGTH || locked} />
      {order?.actions.cancel ? (
        <Button
          variant="danger"
          title={t('payment.cancelOrder')}
          onPress={() => router.dismissTo({ pathname: '/orders/[id]', params: { id: orderId, sheet: 'actions' } })}
        />
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  flex: { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  center: { textAlign: 'center' },
  receive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: c.successSoft,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  receiveAmount: { fontSize: 22, fontWeight: '800' },
  heading: { fontSize: 22, fontWeight: '800' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: c.inkMuted },
  boxes: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'space-between' },
  box: {
    flex: 1,
    maxWidth: 60,
    aspectRatio: 0.9,
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: { borderColor: c.primary },
  boxActive: { borderColor: c.primary, borderWidth: 2.5 },
  boxLocked: { backgroundColor: c.muted, borderColor: c.border },
  digit: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  hiddenInput: { position: 'absolute', opacity: 0.01, width: '100%', height: '100%' },
  noticeText: { color: c.danger, fontWeight: '600' },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: c.warningSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  lockedText: { flex: 1, color: c.warning, fontWeight: '700' },
  doneHero: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl },
  doneCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: c.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
