import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Badge, ErrorView, type IconName, LoadingView, Notice, PaymentStatusBadge } from '@/components/common';
import { HeaderTitle, HeldPill } from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useUser } from '@/lib/auth';
import { ApiError, isApiError } from '@/lib/api';
import { usePricing } from '@/lib/catalog';
import { useNow } from '@/lib/clock';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { bookingsApi } from '@/lib/bookings';
import { eventsApi } from '@/lib/events';
import { marketErrorMessage, stallsApi } from '@/lib/markets';
import { listings, payments, ussdUrl } from '@/lib/listings';
import { formatCountdown, ordersApi } from '@/lib/orders';
import type { ListingResult, Payment } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const POLL_MS = 3000;

/** Problems sending a MoMo prompt (API: 502 provider_unavailable, 409 prompt_pending, 429 + retry_after). */
type PromptIssue = { kind: 'unavailable' } | { kind: 'pending' } | { kind: 'cooldown'; until: number };

/** Prompt reasons that mean the payer declined or couldn't pay (shown as a full-screen state). */
const DECLINE_TITLES: Record<string, MessageKey> = {
  APPROVAL_REJECTED: 'payment.declined.rejectedTitle',
  NOT_ENOUGH_FUNDS: 'payment.declined.fundsTitle',
  PAYER_NOT_FOUND: 'payment.declined.notMomoTitle',
  EXPIRED: 'payment.declined.timeoutTitle',
  'timed out': 'payment.declined.timeoutTitle',
};

/** MoMo Open API `status_reason` codes → message keys; anything else gets a generic message. */
const PROMPT_REASONS: Record<string, MessageKey> = {
  APPROVAL_REJECTED: 'payment.prompt.reason.APPROVAL_REJECTED',
  NOT_ENOUGH_FUNDS: 'payment.prompt.reason.NOT_ENOUGH_FUNDS',
  PAYER_NOT_FOUND: 'payment.prompt.reason.PAYER_NOT_FOUND',
  EXPIRED: 'payment.prompt.reason.EXPIRED',
  'timed out': 'payment.prompt.reason.timeout',
};
const DECLINE_BODIES: Record<string, MessageKey> = {
  APPROVAL_REJECTED: 'payment.declined.rejectedBody',
  NOT_ENOUGH_FUNDS: 'payment.declined.fundsBody',
  PAYER_NOT_FOUND: 'payment.declined.notMomoBody',
  EXPIRED: 'payment.declined.timeoutBody',
  'timed out': 'payment.declined.timeoutBody',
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
  const colors = useColors();
  const styles = useStyles();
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
  const [editingNumber, setEditingNumber] = useState(false);
  const [promptIssue, setPromptIssue] = useState<PromptIssue | null>(null);
  const [backHint, setBackHint] = useState(Platform.OS === 'android');
  const pricing = usePricing().data;
  const now = useNow(true);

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
  /** `details.first`: the first month holds the stall for a short while; renewals are paid by a date instead. */
  const stallFirst = isStall && payment.details.first !== false;
  const stallHold = stallFirst;
  const isPrompt = instructions.request_to_pay || instructions.method === 'momo_openapi';
  const txRequired = instructions.needs_transaction_id;
  const txOptional = !txRequired && instructions.can_submit_transaction_id;
  // Cleared by the API when a new prompt is sent.
  const promptReason = isPrompt && payment.status === 'pending' ? payment.status_reason : null;

  const sendPrompt = async () => {
    setBusy('prompt');
    setActionError(null);
    setPromptIssue(null);
    try {
      const typed = promptPhone.trim();
      const phone = typed && typed !== formatPhone(me.phone) ? typed : undefined;
      setPayment(await payments.requestToPay(payment.id, phone));
      setEditingNumber(false);
    } catch (e) {
      if (isApiError(e, 'provider_unavailable') || (e instanceof ApiError && e.status === 502)) {
        setPromptIssue({ kind: 'unavailable' });
      } else if (isApiError(e, 'prompt_pending')) {
        setPromptIssue({ kind: 'pending' });
      } else if (e instanceof ApiError && e.status === 429) {
        setPromptIssue({ kind: 'cooldown', until: Date.now() + (e.retryAfter ?? 90) * 1000 });
      } else {
        setActionError(errorMessage(t, e));
      }
    } finally {
      setBusy(null);
    }
  };

  const cancelOrder = async () => {
    const ok = await confirm(t('payment.cancelOrderTitle'), t('payment.cancelOrderBody'), {
      ok: t('payment.cancelOrder'),
      cancel: t('payment.keepOrder'),
      destructive: true,
    });
    if (!ok) return;
    await run('cancel', async () => {
      await ordersApi.cancel(payment.ref_id);
      await load();
    });
  };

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
        const result = stallFirst ? await stallsApi.pay(stallId) : await stallsApi.renew(stallId);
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

  const amount = formatRwf(payment.amount_rwf);
  const isManual = !isMock && !isPrompt;
  const holdLabel = stallHold ? t('stall.holdLeft') : isBooking ? t('booking.holdLeft') : t('payment.itemsHeld');
  const holdOver = stallHold ? t('stall.holdOver') : isBooking ? t('booking.holdOver') : t('order.holdOver');
  const hasHold = isOrder || isBooking || stallHold;
  const declined = promptReason && DECLINE_TITLES[promptReason] ? promptReason : null;
  const cooldownMs = promptIssue?.kind === 'cooldown' ? Math.max(0, promptIssue.until - now) : 0;

  const exitButton = (primary: boolean) => {
    const variant = primary ? 'primary' : 'outline';
    if (isOrder) return <Button variant={variant} title={t('payment.viewOrder')} onPress={openOrder} />;
    if (isBooking) return <Button variant={variant} title={t('payment.viewBooking')} onPress={openBooking} />;
    if (isStall) return <Button variant={variant} title={t('payment.viewStall')} onPress={openStall} />;
    if (isEvent) return <Button variant={variant} title={t('payment.viewYardSale')} onPress={openEvent} />;
    if (isItem) return <Button variant={variant} title={t('payment.viewListing')} onPress={openListing} />;
    return null;
  };
  const canRetry = isItem || isOrder || isEvent || isBooking || isStall;

  const headerTitle = isPrompt || isMock ? t('payment.payWithMomo') : t('payment.payAmount', { amount });
  const header = (
    <Stack.Screen
      options={{
        headerTitle: () => <HeaderTitle title={headerTitle} subtitle={t(`paymentPurpose.${payment.purpose}` as MessageKey)} />,
      }}
    />
  );

  // --- Settled: one outcome card with the right exit (DESIGN-BRIEF §3, payment outcomes) ---
  if (payment.status !== 'pending') {
    const outcome = payment.status as 'confirmed' | 'failed' | 'expired' | 'rejected' | 'cancelled';
    const tone = outcome === 'confirmed' ? 'success' : outcome === 'expired' ? 'warning' : outcome === 'cancelled' ? 'muted' : 'danger';
    const icon: IconName =
      outcome === 'confirmed'
        ? 'checkmark-circle-outline'
        : outcome === 'expired'
          ? 'timer-outline'
          : outcome === 'rejected'
            ? 'ban-outline'
            : outcome === 'cancelled'
              ? 'arrow-undo-outline'
              : 'close-circle-outline';
    const body =
      outcome === 'confirmed'
        ? `${t('payment.outcomeBody.confirmed', { amount })} ${t(`payment.confirmedBody.${payment.purpose}` as MessageKey)}`
        : outcome === 'rejected'
          ? t('payment.outcomeBody.rejected', { reason: payment.status_reason || t('payment.noReason') })
          : t(isOrder && outcome === 'expired' ? 'payment.outcomeBody.expiredOrder' : `payment.outcomeBody.${outcome}`);
    return (
      <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
        {header}
        <StatusHero tone={tone} icon={icon} title={t(outcome === 'confirmed' ? 'payment.confirmedTitle' : `payment.outcome.${outcome}`)} body={body} />
        <PaymentStatusBadge status={payment.status} />
        {actionError ? <Label variant="error">{actionError}</Label> : null}
        <View style={styles.actions}>
          {outcome === 'confirmed' ? exitButton(true) : null}
          {(outcome === 'failed' || outcome === 'rejected') && canRetry ? (
            <Button title={t('payment.tryAgain')} onPress={retry} loading={busy === 'retry'} />
          ) : null}
          {outcome === 'expired' && isOrder ? (
            <Button title={t('payment.startAgain')} onPress={() => router.dismissTo('/cart')} />
          ) : null}
          {outcome === 'expired' && !isOrder && canRetry ? (
            <Button title={t('payment.startAgain')} onPress={retry} loading={busy === 'retry'} />
          ) : null}
          {outcome === 'cancelled' && isOrder ? (
            <Button title={t('payment.backToCart')} onPress={() => router.dismissTo('/cart')} />
          ) : null}
          {outcome !== 'confirmed' ? exitButton(false) : null}
        </View>
        <ReferenceCard code={payment.reference_code} onCopy={() => copy(payment.reference_code)} compact />
      </ScrollView>
    );
  }

  // --- MoMo prompt: declined / provider down / cooldown as full states ---
  if (isPrompt && (declined || promptIssue?.kind === 'unavailable')) {
    const unavailable = promptIssue?.kind === 'unavailable';
    return (
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {header}
        <StatusHero
          tone={unavailable ? 'plain' : 'danger'}
          icon={unavailable ? 'cloud-offline-outline' : 'close-circle-outline'}
          title={unavailable ? t('payment.unavailableTitle') : t(DECLINE_TITLES[declined!])}
          body={
            unavailable
              ? t('payment.unavailableBody')
              : t(DECLINE_BODIES[declined!], { amount, phone: promptPhone, time: '' })
          }
        />
        {hasHold ? <HeldPill until={payment.expires_at} label={holdLabel} expired={holdOver} /> : null}
        {declined === 'PAYER_NOT_FOUND' || declined === 'NOT_ENOUGH_FUNDS' || editingNumber ? (
          <PhoneField value={promptPhone} onChange={setPromptPhone} />
        ) : null}
        {actionError ? <Label variant="error">{actionError}</Label> : null}
        <View style={styles.actions}>
          <Button
            title={unavailable ? t('common.retry') : t('payment.tryAgain')}
            onPress={sendPrompt}
            loading={busy === 'prompt'}
            disabled={cooldownMs > 0}
          />
          {!editingNumber && declined !== 'PAYER_NOT_FOUND' && declined !== 'NOT_ENOUGH_FUNDS' ? (
            <Button variant="outline" title={t('payment.changeNumber')} onPress={() => setEditingNumber(true)} />
          ) : null}
          {exitButton(false)}
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={styles.fill}>
      {header}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {backHint && isPrompt && payment.submitted_at ? (
          <Pressable accessibilityRole="button" onPress={() => setBackHint(false)} style={styles.toast}>
            <Label style={styles.toastText}>{t('payment.backHint')}</Label>
            <Ionicons name="close" size={18} color={colors.canvas} />
          </Pressable>
        ) : null}

        {isPrompt ? (
          <>
            <View style={styles.hero}>
              <View style={styles.heroRing}>
                <View style={styles.heroDot}>
                  <Ionicons name="phone-portrait-outline" size={36} color={colors.onPrimary} />
                </View>
              </View>
              <Label variant="title" style={styles.center}>
                {payment.submitted_at ? t('payment.approveOnPhone', { amount }) : t('payment.payWithMomoAmount', { amount })}
              </Label>
              <Label variant="muted" style={styles.center}>
                {payment.submitted_at ? t('payment.promptSentBody', { phone: promptPhone }) : t('payment.numberHint')}
              </Label>
              {hasHold ? <HeldPill until={payment.expires_at} label={holdLabel} expired={holdOver} /> : null}
            </View>

            {!payment.submitted_at || editingNumber ? <PhoneField value={promptPhone} onChange={setPromptPhone} /> : null}

            {payment.submitted_at ? (
              <Steps
                steps={[
                  { title: t(isOrder ? 'payment.step.orderCreated' : 'payment.step.created'), body: t(isOrder ? 'payment.step.stockReserved' : 'payment.step.createdBody'), state: 'done' },
                  {
                    title: t('payment.step.waiting'),
                    body: t('payment.step.sentAgo', { time: formatCountdown(Math.max(0, now - new Date(payment.submitted_at).getTime())) }),
                    state: 'active',
                  },
                  { title: t(isOrder ? 'payment.step.funded' : 'payment.step.confirmed'), body: t(isOrder ? 'payment.step.fundedBody' : 'payment.step.confirmedBody'), state: 'todo' },
                ]}
              />
            ) : null}

            {promptIssue?.kind === 'pending' ? (
              <Notice tone="info">
                <Label style={styles.bold}>{t('payment.stillWaitingTitle')}</Label>
                <Label>{t('payment.stillWaitingBody')}</Label>
              </Notice>
            ) : null}
            {cooldownMs > 0 ? (
              <Notice tone="warning">
                <Label>{t('payment.cooldown', { seconds: Math.ceil(cooldownMs / 1000) })}</Label>
              </Notice>
            ) : null}
            {promptReason && !declined ? (
              <Notice tone="danger">
                <Label style={styles.bold}>{t('payment.prompt.notApproved')}</Label>
                <Label>{t(PROMPT_REASONS[promptReason] ?? 'payment.prompt.reason.other')}</Label>
              </Notice>
            ) : null}
          </>
        ) : null}

        {isManual ? (
          <>
            <ReferenceCard code={payment.reference_code} onCopy={() => copy(payment.reference_code)} />
            <View style={styles.card}>
              <Label variant="label">{t('payment.merchantCode')}</Label>
              <Label style={styles.merchant} accessibilityLabel={`${t('payment.merchantCode')} ${instructions.merchant_code ?? ''}`}>
                {instructions.merchant_code ?? '—'}
              </Label>
              {instructions.ussd && Platform.OS !== 'web' ? (
                <Button title={t('payment.dial', { ussd: instructions.ussd })} onPress={dial} />
              ) : null}
              {instructions.ussd && Platform.OS === 'web' ? (
                <Button variant="soft" title={t('payment.copyUssd')} onPress={() => copy(instructions.ussd!)} />
              ) : null}
              <Label variant="small">
                {t('payment.addReference', { reference: instructions.reference_code, amount: formatRwf(instructions.amount_rwf) })}
              </Label>
            </View>
            {(txRequired || txOptional) && !payment.external_ref ? (
              <View style={styles.card}>
                <Label style={styles.bold}>{txOptional ? t('payment.txTitleOptional') : t('payment.txTitle')}</Label>
                <Input
                  value={txId}
                  onChangeText={setTxId}
                  placeholder={t('payment.txFromSms')}
                  keyboardType="number-pad"
                  accessibilityLabel={txOptional ? t('payment.txTitleOptional') : t('payment.txTitle')}
                />
                <Label variant="small">{txOptional ? t('payment.txSpeeds') : t('payment.txHint')}</Label>
                <Input
                  value={payer}
                  onChangeText={setPayer}
                  placeholder={t('payment.payerPlaceholder')}
                  keyboardType="phone-pad"
                  accessibilityLabel={t('payment.payerPlaceholder')}
                />
                <Button variant={txOptional ? 'soft' : 'primary'} title={t('payment.txSubmit')} onPress={submitTx} loading={busy === 'tx'} />
              </View>
            ) : null}
            {payment.external_ref ? (
              <Notice tone="info">
                <Label style={styles.bold}>{t('payment.submittedTitle')}</Label>
                <Label>{t('payment.submittedBody', { tx: payment.external_ref ?? '' })}</Label>
              </Notice>
            ) : null}
            <View style={styles.statusRow}>
              <Badge tone="warning" label={txOptional ? t('payment.waitingSms') : t('payment.waitingFinance')} />
              <Label variant="small" style={styles.fill}>
                {txOptional
                  ? t('payment.autoConfirmShort')
                  : t('payment.financeWithin', { hours: pricing?.payment_expiry.manual_hours ?? 24 })}
              </Label>
            </View>
            {hasHold ? (
              <HeldPill until={payment.expires_at} label={holdLabel} expired={holdOver} />
            ) : (
              <Label variant="small">{t('payment.expiresAt', { time: formatDateTime(payment.expires_at, locale) })}</Label>
            )}
          </>
        ) : null}

        {isMock ? (
          <>
            <ReferenceCard code={payment.reference_code} onCopy={() => copy(payment.reference_code)} compact />
            {hasHold ? <HeldPill until={payment.expires_at} label={holdLabel} expired={holdOver} /> : null}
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
                    variant="outline"
                    title={t('payment.simulateFail')}
                    onPress={() => simulate('fail')}
                    loading={busy === 'sim-fail'}
                  />
                </View>
              </View>
            </Notice>
          </>
        ) : null}

        {actionError ? <Label variant="error">{actionError}</Label> : null}
        {!isPrompt ? (
          <Label variant="small" style={styles.center}>
            {t('payment.waiting')}
          </Label>
        ) : null}
      </ScrollView>

      {isPrompt ? (
        <View style={styles.footer}>
          {payment.submitted_at && !editingNumber ? (
            <>
              <Button title={t('payment.checkStatus')} onPress={load} />
              <View style={styles.row}>
                <View style={styles.fill}>
                  <Button
                    variant="outline"
                    title={cooldownMs > 0 ? t('payment.resendIn', { seconds: Math.ceil(cooldownMs / 1000) }) : t('payment.resend')}
                    onPress={sendPrompt}
                    loading={busy === 'prompt'}
                    disabled={cooldownMs > 0}
                  />
                </View>
                {isOrder ? (
                  <View style={styles.fill}>
                    <Button variant="danger" title={t('payment.cancelOrder')} onPress={cancelOrder} loading={busy === 'cancel'} />
                  </View>
                ) : (
                  <View style={styles.fill}>
                    <Button variant="outline" title={t('payment.changeNumber')} onPress={() => setEditingNumber(true)} />
                  </View>
                )}
              </View>
            </>
          ) : (
            <Button
              title={t('payment.prompt.send')}
              onPress={sendPrompt}
              loading={busy === 'prompt'}
              disabled={cooldownMs > 0}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Big circle icon + title + body, for declined / unavailable / outcomes. */
function StatusHero({
  tone,
  icon,
  title,
  body,
}: {
  tone: 'success' | 'danger' | 'warning' | 'muted' | 'plain';
  icon: IconName;
  title: string;
  body: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  const bg = { success: colors.successSoft, danger: colors.dangerSoft, warning: colors.warningSoft, muted: colors.muted, plain: 'transparent' }[tone];
  const fg = { success: colors.success, danger: colors.ink, warning: colors.warning, muted: colors.inkMuted, plain: colors.ink }[tone];
  return (
    <View style={styles.hero} accessibilityRole="summary">
      <View style={[styles.statusCircle, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={44} color={fg} />
      </View>
      <Label variant="title" style={[styles.center, styles.heroTitle]}>
        {title}
      </Label>
      <Label variant="muted" style={styles.center}>
        {body}
      </Label>
    </View>
  );
}

/** The NX- payment reference on the dark brand card; tap to copy. */
function ReferenceCard({ code, onCopy, compact = false }: { code: string; onCopy: () => void; compact?: boolean }) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('payment.reference')} ${code}. ${t('payment.copyReference')}`}
      onPress={onCopy}
      style={[styles.refCard, compact && styles.refCardCompact]}>
      <Label style={styles.refLabel}>{t('payment.reference')}</Label>
      <Label style={[styles.refCode, compact && styles.refCodeCompact]}>
        {code}
      </Label>
      {!compact ? <Label style={styles.refHint}>{t('payment.referenceHint')}</Label> : null}
    </Pressable>
  );
}

function PhoneField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.card}>
      <Label style={styles.bold}>{t('payment.prompt.phone')}</Label>
      <Input
        value={value}
        onChangeText={onChange}
        keyboardType="phone-pad"
        autoComplete="tel"
        accessibilityLabel={t('payment.prompt.phone')}
      />
      <Label variant="small">{t('payment.numberDefault')}</Label>
    </View>
  );
}

type Step = { title: string; body: string; state: 'done' | 'active' | 'todo' };

/** Vertical progress: done (teal check), active (yellow), to do (hollow). */
function Steps({ steps }: { steps: Step[] }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.steps}>
      {steps.map((step, i) => (
        <View key={step.title} style={styles.step}>
          <View style={styles.stepRail}>
            <View
              style={[
                styles.stepDot,
                step.state === 'done' && styles.stepDone,
                step.state === 'active' && styles.stepActive,
              ]}>
              {step.state === 'done' ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
              {step.state === 'active' ? <Ionicons name="sync" size={14} color={colors.onAccent} /> : null}
            </View>
            {i < steps.length - 1 ? <View style={[styles.stepLine, step.state === 'done' && styles.stepLineDone]} /> : null}
          </View>
          <View style={styles.stepText}>
            <Label style={[styles.stepTitle, step.state === 'todo' && styles.stepTodo]}>{step.title}</Label>
            <Label variant="small">{step.body}</Label>
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  hero: { alignItems: 'center', gap: Spacing.sm, paddingTop: Spacing.md },
  heroRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroDot: { width: 88, height: 88, borderRadius: 44, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 24 },
  statusCircle: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  actions: { gap: Spacing.sm, alignSelf: 'stretch' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: c.ink,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  toastText: { flex: 1, color: c.canvas, fontSize: 15 },
  card: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  merchant: { fontSize: 30, fontWeight: '800', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  refCard: { backgroundColor: c.brand, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', gap: 4 },
  refCardCompact: { paddingVertical: Spacing.sm },
  refLabel: { color: c.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  refCode: { color: c.onPrimary, fontSize: 34, fontWeight: '800', letterSpacing: 2 },
  refCodeCompact: { fontSize: 22 },
  refHint: { color: c.onPrimary, fontSize: 13, opacity: 0.85, textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  row: { flexDirection: 'row', gap: Spacing.sm },
  bold: { fontWeight: '700' },
  footer: {
    padding: Spacing.md,
    gap: Spacing.sm,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  steps: { gap: 0, paddingHorizontal: Spacing.sm },
  step: { flexDirection: 'row', gap: Spacing.md },
  stepRail: { alignItems: 'center', width: 28 },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDone: { backgroundColor: c.primary, borderColor: c.primary },
  stepActive: { backgroundColor: c.accent, borderColor: c.accent },
  stepLine: { width: 2, flex: 1, minHeight: 24, backgroundColor: c.border },
  stepLineDone: { backgroundColor: c.primary },
  stepText: { flex: 1, paddingBottom: Spacing.md, gap: 2 },
  stepTitle: { fontSize: 16, fontWeight: '700' },
  stepTodo: { color: c.inkMuted },
}));
