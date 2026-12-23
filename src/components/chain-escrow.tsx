/**
 * "Protected on Solana" (API-M2.md "M2b"): proof that an order's money sits in the escrow
 * program — where the money is now (locked, released, refunded, split, held in a dispute), amounts in
 * USDC, the rate, the escrow account and its transactions. Collapsed by default;
 * shown only for orders with `settlement_backend: solana`.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { notify } from '@/lib/dialog';
import { formatDateTime } from '@/lib/format';
import { isMessageKey, useI18n } from '@/lib/i18n';
import type { ChainTx, OrderChain, OrderStatus } from '@/lib/types';

/** USDC with 6 decimals → "20.00 USDC". */
export function formatUsdc(micro: number): string {
  return `${(micro / 1_000_000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`;
}

/** "5xY3…9kQ2" */
export function shortSignature(signature: string): string {
  return signature.length > 12 ? `${signature.slice(0, 4)}…${signature.slice(-4)}` : signature;
}

/** Where the escrowed money is now (API-M3.md "App wording"). */
export type EscrowState = 'unfunded' | 'locked' | 'released' | 'refunded' | 'resolved' | 'disputed';

/**
 * `OrderChain` has no escrow state field, so it is derived: a confirmed settling transaction
 * (release / refund / resolve) wins; otherwise the order status says where the money is.
 */
export function escrowState(chain: OrderChain, status: OrderStatus): EscrowState {
  const settled = (action: string) => chain.transactions.some((tx) => tx.action === action && tx.status === 'confirmed');
  if (settled('resolve')) return 'resolved';
  if (settled('refund')) return 'refunded';
  if (settled('release')) return 'released';
  switch (status) {
    case 'funded':
    case 'delivered':
      return 'locked';
    case 'disputed':
      return 'disputed';
    case 'completed':
      return 'released';
    case 'refunded':
      return 'refunded';
    case 'resolved':
      return 'resolved';
    case 'cancelled':
      // Cancelled after payment means the buyer was refunded; before payment nothing was locked.
      return chain.price_usdc_micro != null ? 'refunded' : 'unfunded';
    default:
      return 'unfunded';
  }
}

const TX_TONE: Record<string, 'brand' | 'warning' | 'danger'> = { confirmed: 'brand', sent: 'warning', failed: 'danger' };

export function ChainEscrow({ chain, status }: { chain: OrderChain; status: OrderStatus }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const state = escrowState(chain, status);

  const openUrl = async (url: string) => {
    try {
      // In-app browser on phones, a new tab on web (the app stays open).
      await WebBrowser.openBrowserAsync(url);
    } catch {
      notify(t('chain.openFailed'), url);
    }
  };

  const txLabel = (tx: ChainTx) => {
    const key = `chain.action.${tx.action}`;
    return isMessageKey(key) ? t(key) : tx.action;
  };
  const statusLabel = (status: string) => {
    const key = `chain.status.${status}`;
    return isMessageKey(key) ? t(key) : status;
  };

  return (
    <View style={styles.box}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={styles.header}>
        <Ionicons name="shield-checkmark" size={18} color={Colors.brand} />
        <Label style={styles.title}>{t('chain.title')}</Label>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textSecondary} />
      </Pressable>
      {open ? (
        <View style={styles.body}>
          {state !== 'unfunded' ? <Label style={styles.bold}>{t(`chain.state.${state}`)}</Label> : null}
          <Label style={styles.small}>{t('chain.explain')}</Label>
          {chain.price_usdc_micro != null ? (
            <View style={styles.amounts}>
              <Row label={t('chain.price')} value={formatUsdc(chain.price_usdc_micro)} />
              {chain.fee_usdc_micro != null ? <Row label={t('chain.fee')} value={formatUsdc(chain.fee_usdc_micro)} /> : null}
              {chain.rwf_per_usdc != null ? (
                <Label variant="muted" style={styles.small}>
                  {t('chain.rate', { rate: Math.round(chain.rwf_per_usdc).toLocaleString('en-US') })}
                </Label>
              ) : null}
            </View>
          ) : (
            <Label variant="muted" style={styles.small}>
              {t('chain.notFunded')}
            </Label>
          )}
          {chain.escrow_url ? (
            <Button variant="secondary" title={t('chain.viewEscrow')} onPress={() => openUrl(chain.escrow_url!)} />
          ) : null}
          {chain.transactions.length > 0 ? (
            <>
              <Label variant="label">{t('chain.transactions')}</Label>
              {chain.transactions.map((tx) => (
                <Pressable
                  key={tx.signature}
                  accessibilityRole="link"
                  accessibilityLabel={`${txLabel(tx)}, ${statusLabel(tx.status)}`}
                  onPress={() => openUrl(tx.url)}
                  style={({ pressed }) => [styles.tx, pressed && styles.pressed]}>
                  <View style={styles.fill}>
                    <Label>{txLabel(tx)}</Label>
                    <Label variant="muted" style={styles.mono}>
                      {shortSignature(tx.signature)} · {formatDateTime(tx.created_at, locale)}
                    </Label>
                  </View>
                  <Badge label={statusLabel(tx.status)} tone={TX_TONE[tx.status] ?? 'neutral'} />
                  <Ionicons name="open-outline" size={16} color={Colors.textSecondary} />
                </Pressable>
              ))}
            </>
          ) : null}
          {chain.cluster !== 'mainnet-beta' ? (
            <Label variant="muted" style={styles.small}>
              {t('chain.testNetwork', { cluster: chain.cluster })}
            </Label>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Label variant="muted">{label}</Label>
      <Label style={styles.bold}>{value}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md },
  title: { flex: 1, fontWeight: '600' },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, gap: Spacing.sm },
  amounts: { gap: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  mono: { fontSize: 12, fontVariant: ['tabular-nums'] },
  tx: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
});
