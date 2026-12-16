/**
 * Where a notification leads and how it reads (in-app list and push taps).
 * Kinds and payload fields: nexhand-api notifications.rs.
 */
import { router } from 'expo-router';

import { formatRwf } from './format';
import type { MessageKey } from './i18n';
import type { NotificationPayload } from './types';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

type Target =
  | { pathname: '/chat/[id]'; params: { id: string } }
  | { pathname: '/payment/[id]'; params: { id: string } }
  | { pathname: '/listings/[id]'; params: { id: string } }
  | { pathname: '/orders/[id]'; params: { id: string } }
  | { pathname: '/dispute/[id]'; params: { id: string } }
  | '/payouts';

/**
 * message.new / offer.* → thread; payment.* → payment; listing.* → my listing;
 * order.* → order; dispute.* → dispute; payout.sent → payouts.
 */
export function notificationTarget(kind: string, payload: NotificationPayload): Target | null {
  if (kind.startsWith('dispute.') && payload.dispute_id) {
    return { pathname: '/dispute/[id]', params: { id: payload.dispute_id } };
  }
  if (kind === 'payout.sent') return '/payouts';
  if ((kind.startsWith('order.') || kind.startsWith('dispute.')) && payload.order_id) {
    return { pathname: '/orders/[id]', params: { id: payload.order_id } };
  }
  if ((kind === 'message.new' || kind.startsWith('offer.')) && payload.conversation_id) {
    return { pathname: '/chat/[id]', params: { id: payload.conversation_id } };
  }
  if (kind.startsWith('payment.') && payload.payment_id) {
    return { pathname: '/payment/[id]', params: { id: payload.payment_id } };
  }
  if ((kind.startsWith('listing.') || kind.startsWith('payment.')) && payload.item_id) {
    return { pathname: '/listings/[id]', params: { id: payload.item_id } };
  }
  // payment.rejected for an order carries order_id instead of item_id.
  if (kind.startsWith('payment.') && payload.order_id) {
    return { pathname: '/orders/[id]', params: { id: payload.order_id } };
  }
  return null;
}

export function openNotification(kind: string, payload: NotificationPayload): boolean {
  const target = notificationTarget(kind, payload);
  if (!target) return false;
  router.push(target);
  return true;
}

const KNOWN = new Set([
  'message.new',
  'offer.received',
  'offer.accepted',
  'offer.declined',
  'payment.confirmed',
  'payment.rejected',
  'listing.expiring',
  'listing.expired',
  'listing.removed',
  'listing.approved',
  'order.paid',
  'order.funded',
  'order.delivered',
  'order.completed',
  'order.cancelled',
  'order.refunded',
  'order.late_payment',
  'order.code_locked',
  'dispute.opened',
  'dispute.message',
  'dispute.resolved',
  'payout.sent',
]);

/** Kinds whose text depends on who receives them (`payload.role`). */
const BY_ROLE = new Set(['order.completed', 'order.refunded']);

/** Localized title and body for a notification. */
export function notificationText(t: T, kind: string, p: NotificationPayload): { title: string; body: string } {
  if (!KNOWN.has(kind)) return { title: t('app.name'), body: '' };
  if (kind === 'message.new') {
    return { title: p.sender_name || t('chat.someone'), body: p.preview ?? '' };
  }
  const vars = {
    title: p.title ?? '',
    amount: p.amount_rwf != null ? formatRwf(p.amount_rwf) : '',
    reason: p.reason ?? '',
    note: p.note ?? '',
  };
  const base = BY_ROLE.has(kind) && p.role === 'seller' ? `notif.${kind}.seller` : `notif.${kind}`;
  // payout.sent has `title` (the order's item) on newer notifications only.
  const bodyKey = kind === 'payout.sent' && p.title ? `${base}.bodyTitle` : `${base}.body`;
  return {
    title: t(`${base}.title` as MessageKey),
    body: t(bodyKey as MessageKey, vars),
  };
}
