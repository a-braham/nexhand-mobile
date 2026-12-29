import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { EmptyView, ErrorView, ListRow, LoadingView, Notice } from '@/components/common';
import { PayoutStatusBadge } from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, formatRwf } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { payoutsApi } from '@/lib/orders';
import { formatPhone } from '@/lib/phone';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Payout, PayoutMethod } from '@/lib/types';
import { makeStyles } from '@/lib/theme';

/** Profile → Payouts: the MoMo number sales and refunds go to, and my payouts. */
export default function PayoutsScreen() {
  const styles = useStyles();
  const { t, locale } = useI18n();
  const [method, setMethod] = useState<PayoutMethod | null>(null);
  const [payouts, setPayouts] = useState<Payout[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [number, setNumber] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [m, list] = await Promise.all([payoutsApi.method(), payoutsApi.list()]);
      setMethod(m);
      setPayouts(list.data);
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if (event.type === 'resync') load();
    else if (event.type === 'notification.new' && event.notification.kind === 'payout.sent') load();
  });

  if (!method || !payouts) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      setMethod(await payoutsApi.setMethod(number.trim()));
      setEditing(false);
      setSaved(true);
    } catch (e) {
      setSaveError(errorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      <Label variant="label">{t('payouts.number')}</Label>
      <Label variant="subtitle">{formatPhone(method.msisdn)}</Label>
      <Label variant="muted">
        {method.is_account_phone ? t('payouts.accountPhone') : t('payouts.customNumber')}
      </Label>
      {editing ? (
        <View style={styles.form}>
          <Input
            value={number}
            onChangeText={setNumber}
            placeholder={t('payouts.placeholder')}
            accessibilityLabel={t('payouts.number')}
            keyboardType="phone-pad"
            autoFocus
          />
          <Label variant="muted" style={styles.small}>
            {t('payouts.mtnOnly')}
          </Label>
          {saveError ? <Label variant="error">{saveError}</Label> : null}
          <View style={styles.row}>
            <View style={styles.fill}>
              <Button variant="secondary" title={t('common.cancel')} onPress={() => setEditing(false)} />
            </View>
            <View style={styles.fill}>
              <Button title={t('profile.save')} onPress={save} loading={saving} disabled={!number.trim()} />
            </View>
          </View>
        </View>
      ) : (
        <Button
          variant="secondary"
          title={t('payouts.change')}
          onPress={() => {
            setNumber(method.is_account_phone ? '' : formatPhone(method.msisdn));
            setEditing(true);
            setSaved(false);
          }}
        />
      )}
      {saved ? (
        <Notice tone="success">
          <Label>{t('payouts.saved')}</Label>
        </Notice>
      ) : null}

      <Label variant="label">{t('payouts.history')}</Label>
      {payouts.length === 0 ? (
        <EmptyView icon="cash-outline" title={t('payouts.empty')} body={t('payouts.emptyHint')} />
      ) : (
        payouts.map((p) => (
          <ListRow
            key={p.id}
            icon={p.kind === 'refund' ? 'return-down-back-outline' : 'cash-outline'}
            title={`${t(p.kind === 'refund' && p.stall_id ? 'payouts.kindStallRefund' : (PAYOUT_KIND[p.kind] ?? 'payouts.kindSale'))} · ${formatRwf(p.amount_rwf)}`}
            subtitle={[
              formatPhone(p.msisdn),
              formatDateTime(p.sent_at ?? p.created_at, locale),
              p.external_ref ? t('payouts.ref', { ref: p.external_ref }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            right={<PayoutStatusBadge status={p.status} />}
            onPress={
              p.order_id
                ? () => router.push({ pathname: '/orders/[id]', params: { id: p.order_id! } })
                : p.stall_id
                  ? () => router.push({ pathname: '/stalls/[id]', params: { id: p.stall_id! } })
                  : p.booking_id
                  ? () => router.push({ pathname: '/bookings/[id]', params: { id: p.booking_id! } })
                  : p.event_id
                    ? () => router.push({ pathname: '/organizer/[id]', params: { id: p.event_id! } })
                    : undefined
            }
          />
        ))
      )}
    </ScrollView>
  );
}

/** M4 adds `organizer` (settled table fees) and `deposit` (a no-show deposit released to the organizer). */
const PAYOUT_KIND: Record<string, MessageKey> = {
  seller: 'payouts.kindSale',
  refund: 'payouts.kindRefund',
  organizer: 'payouts.kindOrganizer',
  deposit: 'payouts.kindDeposit',
};

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl },
  form: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  fill: { flex: 1 },
  small: { fontSize: 13, color: c.inkMuted },
}));
