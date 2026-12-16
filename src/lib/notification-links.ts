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
  | { pathname: '/listings/[id]'; params: { id: string } };

/** message.new / offer.* → thread; payment.* → payment; listing.* → my listing. */
export function notificationTarget(kind: string, payload: NotificationPayload): Target | null {
  if ((kind === 'message.new' || kind.startsWith('offer.')) && payload.conversation_id) {
    return { pathname: '/chat/[id]', params: { id: payload.conversation_id } };
  }
  if (kind.startsWith('payment.') && payload.payment_id) {
    return { pathname: '/payment/[id]', params: { id: payload.payment_id } };
  }
  if ((kind.startsWith('listing.') || kind.startsWith('payment.')) && payload.item_id) {
    return { pathname: '/listings/[id]', params: { id: payload.item_id } };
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
]);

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
  };
  return {
    title: t(`notif.${kind}.title` as MessageKey),
    body: t(`notif.${kind}.body` as MessageKey, vars),
  };
}
