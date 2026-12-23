import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ErrorView, LoadingView, Notice, PaymentStatusBadge } from '@/components/common';
import { Countdown } from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useUser } from '@/lib/auth';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { bookingsApi } from '@/lib/bookings';
import { eventsApi } from '@/lib/events';
import { marketErrorMessage, stallsApi } from '@/lib/markets';
import { listings, payments, ussdUrl } from '@/lib/listings';
import { ordersApi } from '@/lib/orders';
import type { ListingResult, Payment, Stall } from '@/lib/types';

const POLL_MS = 3000;

/** MoMo Open API `status_reason` codes → message keys; anything else gets a generic message. */
const PROMPT_REASONS: Record<string, MessageKey> = {
  APPROVAL_REJECTED: 'payment.prompt.reason.APPROVAL_REJECTED',
  NOT_ENOUGH_FUNDS: 'payment.prompt.reason.NOT_ENOUGH_FUNDS',
  PAYER_NOT_FOUND: 'payment.prompt.reason.PAYER_NOT_FOUND',
  EXPIRED: 'payment.prompt.reason.EXPIRED',
  'timed out': 'payment.prompt.reason.timeout',
};

/**
 * Pay a fee: show the instructions for the provider and poll `GET /v1/payments/{id}`
 * until it's settled.
 * - `manual`: dial the USSD, then submit the MoMo transaction id (required).
 * - `telerivet`: dial the USSD; the transaction id is optional (speeds up matching).
 * - `momo_openapi`: send a payment prompt to a phone (`request-to-pay`), approve it there.
 * - `mock` (dev only): simulate the outcome.
 */
export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const me = useUser();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txId, setTxId] = useState('');
  const [payer, setPayer] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [focused, setFocused] = useState(true);
  const [promptPhone, setPromptPhone] = useState(() => formatPhone(me.phone));
  /** Market stall payments (API-M5.md §4): the stall, to tell the first month (held stall) from a renewal. */
  const [stall, setStall] = useState<Stall | null>(null);


  const load = useCallback(async () => {
    try {
      const next = await payments.get(id);
      setPayment(next);
      setError(null);
      const stallId = next.purpose === 'stall_subscription' ? next.details.stall_id : null;
      if (typeof stallId === 'string') setStall(await stallsApi.get(stallId).catch(() => null));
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
      setActionError(isStall ? marketErrorMessage(t, e) : errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  const instructions = payment.instructions;
  const isMock = payment.provider === 'mock' || instructions.method === 'mock';
  const isItem = payment.ref_type === 'item';
  /** Buyer Protection order (API-M2.md): the payment expires with the stock hold. */
  const isOrder = payment.purpose === 'order_escrow';
  /** Yard Sale Pass (API-M3.md): publishing the sale again returns the open payment or a new one. */
  const isEvent = payment.purpose === 'yard_sale_pass' || payment.ref_type === 'event';
  /** Pop-up table (API-M4.md): fee + deposit; the table is held while the payment is open. Try again → `POST /v1/bookings/{id}/pay`. */
  const isBooking = payment.purpose === 'table_fee' || payment.ref_type === 'booking';
  /** Market stall month (API-M5.md §4): `details.stall_id`; Try again → pay (first month) or renew. */
  const stallId = typeof payment.details.stall_id === 'string' ? payment.details.stall_id : null;
  const isStall = payment.purpose === 'stall_subscription' && !!stallId;
  /** The first month holds the stall for a short while; renewals are paid by a date instead. */
  const stallHold = isStall && (stall?.status ?? 'pending_payment') === 'pending_payment';
  const isPrompt = instructions.request_to_pay || instructions.method === 'momo_openapi';
  const txRequired = instructions.needs_transaction_id;
  const txOptional = !txRequired && instructions.can_submit_transaction_id;
  // Cleared by the API when a new prompt is sent.
  const promptReason = isPrompt && payment.status === 'pending' ? payment.status_reason : null;

  const sendPrompt = () =>
    run('prompt', async () => {
      const typed = promptPhone.trim();
      const phone = typed && typed !== formatPhone(me.phone) ? typed : undefined;
      setPayment(await payments.requestToPay(payment.id, phone));
    });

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
      if (isOrder) {
        // A new payment while the hold lasts; 409 order_not_payable once it's over.
        const next = await ordersApi.pay(payment.ref_id);
        if (next.id === payment.id) setPayment(next);
        else router.replace({ pathname: '/payment/[id]', params: { id: next.id } });
        return;
      }
      if (isStall && stallId) {
        // First month: the open payment, or a new one while the hold lasts (409 stall_not_payable).
        // Later months: the open renewal payment, or a new one (409 not_renewable).
        const current = await stallsApi.get(stallId);
        const result = current.status === 'pending_payment' ? await stallsApi.pay(stallId) : await stallsApi.renew(stallId);
        const next = result.payment;
        if (!next) router.dismissTo({ pathname: '/stalls/[id]', params: { id: stallId } });
        else if (next.id === payment.id) setPayment(next);
        else router.replace({ pathname: '/payment/[id]', params: { id: next.id } });
        return;
      }
      if (isBooking) {
        // The open payment, or a new one while the hold lasts; 409 booking_not_payable after.
        const next = await bookingsApi.pay(payment.ref_id);
        if (next.id === payment.id) setPayment(next);
        else router.replace({ pathname: '/payment/[id]', params: { id: next.id } });
        return;
      }
      if (isEvent) {
        const published = await eventsApi.publish(payment.ref_id);
        if (published.payment && published.payment.id !== payment.id) {
          router.replace({ pathname: '/payment/[id]', params: { id: published.payment.id } });
        } else if (published.payment) {
          setPayment(published.payment);
        } else {
          router.dismissTo({ pathname: '/my-yard-sales/[id]', params: { id: payment.ref_id } });
        }
        return;
      }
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

  const openOrder = () => router.dismissTo({ pathname: '/orders/[id]', params: { id: payment.ref_id } });
  const openEvent = () => router.dismissTo({ pathname: '/my-yard-sales/[id]', params: { id: payment.ref_id } });
  const openStall = () => router.dismissTo({ pathname: '/stalls/[id]', params: { id: stallId ?? '' } });
  const openBooking = () => router.dismissTo({ pathname: '/bookings/[id]', params: { id: payment.ref_id } });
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
          {isOrder || isBooking || stallHold ? (
            <View style={styles.centerBox}>
              <Countdown
                until={payment.expires_at}
                label={stallHold ? t('stall.holdLeft') : isBooking ? t('booking.holdLeft') : t('order.holdLeft')}
                expired={stallHold ? t('stall.holdOver') : isBooking ? t('booking.holdOver') : t('order.holdOver')}
              />
            </View>
          ) : (
            <Label variant="muted">
              {t('payment.expiresAt', { time: formatDateTime(payment.expires_at, locale) })}
            </Label>
          )}

          {isPrompt ? (
            <View style={styles.section}>
              <Label variant="subtitle">{t('payment.prompt.title')}</Label>
              <Label variant="muted">{t('payment.prompt.hint', { amount: formatRwf(payment.amount_rwf) })}</Label>
              <Input
                value={promptPhone}
                onChangeText={setPromptPhone}
                placeholder={t('payment.prompt.phone')}
                keyboardType="phone-pad"
                accessibilityLabel={t('payment.prompt.phone')}
              />
              <Button
                title={payment.submitted_at ? t('payment.prompt.again') : t('payment.prompt.send')}
                onPress={sendPrompt}
                loading={busy === 'prompt'}
              />
              {payment.submitted_at && !promptReason ? (
                <Notice tone="info">
                  <Label style={styles.bold}>{t('payment.prompt.sentTitle')}</Label>
                  <Label>{t('payment.prompt.sentBody', { amount: formatRwf(payment.amount_rwf) })}</Label>
                </Notice>
              ) : null}
              {promptReason ? (
                <Notice tone="danger">
                  <Label style={styles.bold}>{t('payment.prompt.notApproved')}</Label>
                  <Label>{t(PROMPT_REASONS[promptReason] ?? 'payment.prompt.reason.other')}</Label>
                  <Label>{t('payment.prompt.tryAgainHint')}</Label>
                </Notice>
              ) : null}
            </View>
          ) : null}

          {!isMock && !isPrompt ? (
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

          {(txRequired || txOptional) && !isPrompt && !payment.external_ref ? (
            <View style={styles.section}>
              <Label variant="subtitle">{txOptional ? t('payment.txTitleOptional') : t('payment.txTitle')}</Label>
              <Label variant="muted">{txOptional ? t('payment.txHintOptional') : t('payment.txHint')}</Label>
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

          {txOptional && !payment.external_ref ? (
            <Label variant="muted">{t('payment.autoConfirm')}</Label>
          ) : null}

          {payment.external_ref && !isPrompt ? (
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

      {payment.status !== 'pending' && payment.status !== 'confirmed' && payment.status !== 'cancelled' && (isItem || isOrder || isEvent || isBooking || isStall) ? (
        <Button title={t('payment.tryAgain')} onPress={retry} loading={busy === 'retry'} />
      ) : null}
      {isItem ? <Button variant="secondary" title={t('payment.viewListing')} onPress={openListing} /> : null}
      {isEvent ? (
        <Button
          variant={payment.status === 'confirmed' ? 'primary' : 'secondary'}
          title={t('payment.viewYardSale')}
          onPress={openEvent}
        />
      ) : null}
      {isOrder ? (
        <Button
          variant={payment.status === 'confirmed' ? 'primary' : 'secondary'}
          title={t('payment.viewOrder')}
          onPress={openOrder}
        />
      ) : null}
      {isStall ? (
        <Button
          variant={payment.status === 'confirmed' ? 'primary' : 'secondary'}
          title={t('payment.viewStall')}
          onPress={openStall}
        />
      ) : null}
      {isBooking ? (
        <Button
          variant={payment.status === 'confirmed' ? 'primary' : 'secondary'}
          title={t('payment.viewBooking')}
          onPress={openBooking}
        />
      ) : null}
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
  centerBox: { alignItems: 'center' },
});
