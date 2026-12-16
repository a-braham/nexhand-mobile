import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ErrorView, LoadingView, Notice, PaymentStatusBadge } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { listings, payments, ussdUrl } from '@/lib/listings';
import type { ListingResult, Payment } from '@/lib/types';

const POLL_MS = 3000;

/**
 * Pay a fee (API-M1.md, "Pricing and payments"): show the instructions, dial the
 * USSD, submit the MoMo transaction id (manual) or simulate (mock, dev only),
 * and poll `GET /v1/payments/{id}` until it's settled.
 */
export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txId, setTxId] = useState('');
  const [payer, setPayer] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [focused, setFocused] = useState(true);

  const load = useCallback(async () => {
    try {
      setPayment(await payments.get(id));
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      load();
      return () => setFocused(false);
    }, [load])
  );

  const pending = payment?.status === 'pending';
  useEffect(() => {
    if (!pending || !focused) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [pending, focused, load]);

  if (!payment) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const run = async (name: string, task: () => Promise<void>) => {
    setBusy(name);
    setActionError(null);
    try {
      await task();
    } catch (e) {
      setActionError(errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  const instructions = payment.instructions;
  const isMock = payment.provider === 'mock' || instructions.method === 'mock';
  const isItem = payment.ref_type === 'item';

  const submitTx = () =>
    run('tx', async () => {
      const value = txId.replace(/\s+/g, '');
      if (!value) throw new Error(t('error.transaction_id_required'));
      setPayment(await payments.submitTransactionId(payment.id, value, payer.trim() || undefined));
    });

  const simulate = (outcome: 'confirm' | 'fail') =>
    run(`sim-${outcome}`, async () => setPayment(await payments.simulate(payment.id, outcome)));

  const dial = async () => {
    if (!instructions.ussd) return;
    const url = ussdUrl(instructions.ussd);
    try {
      await Linking.openURL(url);
    } catch {
      notify(t('payment.dialFailed'), instructions.ussd);
    }
  };

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    notify(t('common.copied'));
  };

  /** Rejected / expired / failed → open a new payment for the same thing. */
  const retry = () =>
    run('retry', async () => {
      let result: ListingResult;
      const days = Number(payment.details.days);
      switch (payment.purpose) {
        case 'listing_fee':
          result = await listings.publish(payment.ref_id);
          break;
        case 'renewal':
          result = await listings.renew(payment.ref_id);
          break;
        case 'boost':
          if (!Number.isFinite(days)) {
            router.dismissTo({ pathname: '/listings/[id]', params: { id: payment.ref_id } });
            return;
          }
          result = await listings.boost(payment.ref_id, days);
          break;
        default:
          // Band upgrades are restarted from the edit screen with the new price.
          router.dismissTo({ pathname: '/listings/[id]', params: { id: payment.ref_id } });
          return;
      }
      if (result.payment) router.replace({ pathname: '/payment/[id]', params: { id: result.payment.id } });
      else router.dismissTo({ pathname: '/listings/[id]', params: { id: payment.ref_id } });
    });

  const openListing = () => router.dismissTo({ pathname: '/listings/[id]', params: { id: payment.ref_id } });

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.summary}>
        <Label variant="muted">{t(`paymentPurpose.${payment.purpose}`)}</Label>
        <Label style={styles.amount}>{formatRwf(payment.amount_rwf)}</Label>
        <View>
          <PaymentStatusBadge status={payment.status} />
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('payment.copyReference')}
        onPress={() => copy(payment.reference_code)}
        style={styles.reference}>
        <View style={styles.fill}>
          <Label variant="label">{t('payment.reference')}</Label>
          <Label style={styles.code}>{payment.reference_code}</Label>
        </View>
        <Ionicons name="copy-outline" size={20} color={Colors.brand} />
      </Pressable>

      {payment.status === 'pending' ? (
        <>
          <Label variant="muted">
            {t('payment.expiresAt', { time: formatDateTime(payment.expires_at, locale) })}
          </Label>

          {!isMock ? (
            <View style={styles.section}>
              <Label variant="subtitle">{t('payment.howTo')}</Label>
              <Label>{t('payment.step1', { ussd: instructions.ussd ?? '—' })}</Label>
              <Label>
                {t('payment.step2', {
                  amount: formatRwf(instructions.amount_rwf),
                  merchant: instructions.merchant_code ?? '—',
                })}
              </Label>
              <Label>{t('payment.step3', { reference: instructions.reference_code })}</Label>
              <Label>{t('payment.step4')}</Label>
              {instructions.ussd && Platform.OS !== 'web' ? (
                <Button title={t('payment.dial', { ussd: instructions.ussd })} onPress={dial} />
              ) : null}
              {instructions.ussd && Platform.OS === 'web' ? (
                <Button variant="secondary" title={t('payment.copyUssd')} onPress={() => copy(instructions.ussd!)} />
              ) : null}
            </View>
          ) : null}

          {instructions.needs_transaction_id && !payment.submitted_at ? (
            <View style={styles.section}>
              <Label variant="subtitle">{t('payment.txTitle')}</Label>
              <Label variant="muted">{t('payment.txHint')}</Label>
              <Input
                value={txId}
                onChangeText={setTxId}
                placeholder={t('payment.txPlaceholder')}
                keyboardType="number-pad"
                accessibilityLabel={t('payment.txTitle')}
              />
              <Input
                value={payer}
                onChangeText={setPayer}
                placeholder={t('payment.payerPlaceholder')}
                keyboardType="phone-pad"
                accessibilityLabel={t('payment.payerPlaceholder')}
              />
              <Button title={t('payment.txSubmit')} onPress={submitTx} loading={busy === 'tx'} />
            </View>
          ) : null}

          {payment.submitted_at ? (
            <Notice tone="info">
              <Label style={styles.bold}>{t('payment.submittedTitle')}</Label>
              <Label>{t('payment.submittedBody', { tx: payment.external_ref ?? '' })}</Label>
            </Notice>
          ) : null}

          {isMock ? (
            <Notice tone="warning">
              <Label style={styles.bold}>{t('payment.devOnly')}</Label>
              <Label>{t('payment.mockHint')}</Label>
              <View style={styles.row}>
                <View style={styles.fill}>
                  <Button
                    title={t('payment.simulateConfirm')}
                    onPress={() => simulate('confirm')}
                    loading={busy === 'sim-confirm'}
                  />
                </View>
                <View style={styles.fill}>
                  <Button
                    variant="secondary"
                    title={t('payment.simulateFail')}
                    onPress={() => simulate('fail')}
                    loading={busy === 'sim-fail'}
                  />
                </View>
              </View>
            </Notice>
          ) : null}

          <Label variant="muted" style={styles.center}>
            {t('payment.waiting')}
          </Label>
        </>
      ) : null}

      {payment.status === 'confirmed' ? (
        <Notice tone="success">
          <Label variant="subtitle">{t('payment.confirmedTitle')}</Label>
          <Label>{t(`payment.confirmedBody.${payment.purpose}`)}</Label>
        </Notice>
      ) : null}

      {payment.status === 'rejected' || payment.status === 'failed' || payment.status === 'expired' || payment.status === 'cancelled' ? (
        <Notice tone={payment.status === 'expired' || payment.status === 'cancelled' ? 'warning' : 'danger'}>
          <Label variant="subtitle">{t(`payment.outcome.${payment.status}`)}</Label>
          {payment.status_reason ? <Label>{t('payment.reason', { reason: payment.status_reason })}</Label> : null}
        </Notice>
      ) : null}

      {actionError ? <Label variant="error">{actionError}</Label> : null}

      {payment.status !== 'pending' && payment.status !== 'confirmed' && payment.status !== 'cancelled' && isItem ? (
        <Button title={t('payment.tryAgain')} onPress={retry} loading={busy === 'retry'} />
      ) : null}
      {isItem ? <Button variant="secondary" title={t('payment.viewListing')} onPress={openListing} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md },
  summary: { alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.md },
  amount: { fontSize: 32, fontWeight: '700', color: Colors.text },
  reference: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
  },
  code: { fontSize: 22, fontWeight: '700', letterSpacing: 1 },
  fill: { flex: 1 },
  section: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  bold: { fontWeight: '600' },
  center: { textAlign: 'center' },
});
