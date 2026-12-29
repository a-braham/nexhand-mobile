/**
 * Where a notification leads and how it reads (in-app list and push taps).
 * Kinds and payload fields: nexhand-api notifications.rs.
 */
import { router } from 'expo-router';

import { formatKigaliDay, formatKigaliTime } from './events';
import { formatRwf } from './format';
import { formatDay, stallReasonText } from './markets';
import { isMessageKey, type MessageKey } from './i18n';
import type { NotificationPayload } from './types';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

type Target =
  | { pathname: '/chat/[id]'; params: { id: string } }
  | { pathname: '/payment/[id]'; params: { id: string } }
  | { pathname: '/listings/[id]'; params: { id: string } }
  | { pathname: '/orders/[id]'; params: { id: string } }
  | { pathname: '/dispute/[id]'; params: { id: string } }
  | { pathname: '/yard-sale/[id]'; params: { id: string } }
  | { pathname: '/my-yard-sales/[id]'; params: { id: string } }
  | { pathname: '/pop-up/[id]'; params: { id: string } }
  | { pathname: '/bookings/[id]'; params: { id: string } }
  | { pathname: '/organizer/[id]'; params: { id: string } }
  | { pathname: '/market/[id]'; params: { id: string } }
  | { pathname: '/organizer/market/[id]'; params: { id: string } }
  | { pathname: '/stalls/[id]'; params: { id: string } }
  | { pathname: '/s/[slug]'; params: { slug: string } }
  | '/verification'
  | '/my-storefront'
  | '/payouts'
  | '/yard-sales'
  | { pathname: '/yard-sales'; params: { type: 'pop_up' | 'market' } }
  | '/organizer';

/** Yard sale kinds that only the host gets: they open the host view. */
const HOST_EVENT_KINDS = new Set(['event.published', 'event.in_review', 'event.ended']);

/**
 * message.new / offer.* (incl. M6a offer.countered) → thread; payment.* → payment; listing.* → my listing;
 * order.* → order; dispute.* → dispute; payout.sent → payouts; event.* → the yard sale or pop-up
 * by `type` (host kinds → the host / organizer view; older notices without `type` still land
 * right through the screens' redirects); booking.* → the booking (seller or organizer view);
 * event.settled → the organizer view; organizer.* → Organizer.
 * M5: verification.* → Verification; storefront.new_items → the storefront, storefront.removed /
 * restored → My storefront; market.* → the market; stall.* and payment.* with `stall_id` → the stall
 * (vendor or organizer view); event.* for a market → the market or the organizer's market view.
 */
export function notificationTarget(kind: string, payload: NotificationPayload): Target | null {
  if (kind.startsWith('verification.')) return '/verification';
  if (kind === 'storefront.new_items' && payload.slug) {
    return { pathname: '/s/[slug]', params: { slug: payload.slug } };
  }
  if (kind.startsWith('storefront.')) return '/my-storefront';
  if (kind.startsWith('market.') && payload.event_id) {
    return { pathname: '/market/[id]', params: { id: payload.event_id } };
  }
  // Stall notices and stall payments (`payment.*` carries `stall_id` and `event_id`): the stall.
  if ((kind.startsWith('stall.') || kind.startsWith('payment.')) && payload.stall_id) {
    return { pathname: '/stalls/[id]', params: { id: payload.stall_id } };
  }
  // booking.contest_resolved goes to both sides: the organizer's copy (`role`) opens the organizer view.
  if (kind === 'booking.contest_resolved' && payload.role === 'organizer' && payload.event_id) {
    return { pathname: '/organizer/[id]', params: { id: payload.event_id } };
  }
  // payment.* for a table fee carries `booking_id`; for a Yard Sale Pass `event_id` (the host view,
  // which hands pop-ups to the organizer view); `item_id` is only for listing payments.
  if (kind.startsWith('payment.') && payload.booking_id) {
    return { pathname: '/bookings/[id]', params: { id: payload.booking_id } };
  }
  if (kind.startsWith('payment.') && payload.event_id) {
    return { pathname: '/my-yard-sales/[id]', params: { id: payload.event_id } };
  }
  if (kind.startsWith('booking.') && payload.booking_id) {
    return { pathname: '/bookings/[id]', params: { id: payload.booking_id } };
  }
  if (kind === 'event.settled' && payload.event_id) {
    return payload.type === 'market'
      ? { pathname: '/organizer/market/[id]', params: { id: payload.event_id } }
      : { pathname: '/organizer/[id]', params: { id: payload.event_id } };
  }
  if (kind.startsWith('organizer.')) return '/organizer';
  if (kind.startsWith('event.') && payload.event_id) {
    // `event.removed` goes to the host and RSVP'd members (`role`); a removed sale 404s for members,
    // so they go to the list.
    const popUp = payload.type === 'pop_up';
    const market = payload.type === 'market';
    if (kind === 'event.removed' && payload.role !== 'host') {
      return popUp || market ? { pathname: '/yard-sales', params: { type: market ? 'market' : 'pop_up' } } : '/yard-sales';
    }
    const host = HOST_EVENT_KINDS.has(kind) || (kind === 'event.removed' && payload.role === 'host');
    if (market) {
      return host
        ? { pathname: '/organizer/market/[id]', params: { id: payload.event_id } }
        : { pathname: '/market/[id]', params: { id: payload.event_id } };
    }
    if (popUp) {
      return host
        ? { pathname: '/organizer/[id]', params: { id: payload.event_id } }
        : { pathname: '/pop-up/[id]', params: { id: payload.event_id } };
    }
    return host
      ? { pathname: '/my-yard-sales/[id]', params: { id: payload.event_id } }
      : { pathname: '/yard-sale/[id]', params: { id: payload.event_id } };
  }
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
  // M6a: review.received (seller) and review.replied (buyer) open the order with the review.
  if (kind.startsWith('review.') && payload.order_id) {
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
  'offer.countered',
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
  'event.published',
  'event.in_review',
  'event.open',
  'event.starting',
  'event.changed',
  'event.cancelled',
  'event.ended',
  'event.removed',
  'organizer.approved',
  'organizer.rejected',
  'booking.confirmed',
  'booking.requested',
  'booking.new',
  'booking.rejected',
  'booking.cancelled',
  'booking.checked_in',
  'booking.no_show',
  'booking.contested',
  'booking.contest_resolved',
  'booking.late_payment',
  'event.settled',
  'verification.approved',
  'verification.rejected',
  'verification.revoked',
  'storefront.removed',
  'storefront.restored',
  'storefront.new_items',
  'market.tomorrow',
  'market.day_cancelled',
  'stall.requested',
  'stall.new',
  'stall.renewed',
  'stall.cancelled',
  'stall.lapsed',
  'stall.approved',
  'stall.rejected',
  'stall.renewal_due',
  'stall.grace',
  'stall.ended',
  'stall.late_payment',
  'review.received',
  'review.replied',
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
    reason: p.reason ? stallReasonText(t, p.reason) : '',
    note: p.note ?? '',
    time: p.starts_at ? formatKigaliTime(p.starts_at) : '',
    sold: p.sold ?? 0,
    leftovers: p.leftovers ?? 0,
    table: p.table ?? '',
    seller: p.seller_name || t('chat.someone'),
    refund: formatRwf(p.refund_rwf ?? 0),
    deposit: formatRwf(p.deposit_rwf ?? 0),
    payout: formatRwf(p.payout_rwf ?? 0),
    until: p.contest_until ? `${formatKigaliDay(t, p.contest_until)} ${formatKigaliTime(p.contest_until)}` : '',
    // M5
    stall: p.stall_type ?? '',
    vendor: p.vendor_name || t('chat.someone'),
    due: formatDay(t, p.due_on),
    days: p.days_left ?? 0,
    grace: formatDay(t, p.grace_until),
    date: formatDay(t, p.date),
    vendors: (p.followed_vendors ?? []).join(', '),
    name: p.name ?? '',
    count: p.count ?? 0,
    first: p.titles?.[0] ?? '',
    rating: p.rating ?? 0,
  };
  let base = BY_ROLE.has(kind) && p.role === 'seller' ? `notif.${kind}.seller` : `notif.${kind}`;
  // event.* for a pop-up or market has its own wording (`notif.event.<x>.pop_up.*`, `.market.*`) where it differs.
  if (
    kind.startsWith('event.') &&
    (p.type === 'pop_up' || p.type === 'market') &&
    isMessageKey(`notif.${kind}.${p.type}.title`)
  ) {
    base = `notif.${kind}.${p.type}`;
  }
  // stall.lapsed goes to the vendor and (role organizer) the organizer.
  if (kind === 'stall.lapsed' && p.role === 'organizer') base = 'notif.stall.lapsed.organizer';
  // stall.ended: by the organizer, Nexhand or the system (unpaid, market over); the organizer's copy has `role`.
  if (kind === 'stall.ended') {
    if (p.role === 'organizer') base = 'notif.stall.ended.toOrganizer';
    else if (p.by === 'organizer' || p.by === 'staff') base = `notif.stall.ended.${p.by}`;
    // System ends (unpaid, market over) carry a reason code, worded in `vars.reason`.
    else if (p.by === 'system') base = (p.refund_rwf ?? 0) > 0 ? 'notif.stall.ended.systemRefund' : 'notif.stall.ended.system';
  }
  // market.tomorrow names the followed vendors when there are any; new_items the count.
  if (kind === 'market.tomorrow' && p.followed_vendors?.length) base = 'notif.market.tomorrow.followed';
  if (kind === 'storefront.new_items' && (p.count ?? 0) > 1) base = 'notif.storefront.new_items.many';
  // booking.cancelled goes to "the other side": by the seller → the organizer reads it.
  if (kind === 'booking.cancelled' && p.by) base = `notif.booking.cancelled.${p.by}`;
  // booking.contest_resolved goes to both: the decision names the outcome.
  if (kind === 'booking.contest_resolved' && (p.decision === 'refund' || p.decision === 'release')) {
    base = `notif.booking.contest_resolved.${p.decision}`;
  }
  // payout.sent has `title` (the order's item) on newer notifications only; event.cancelled and
  // event.removed have a reason only sometimes (removed: the host's copy).
  const bodyKey =
    kind === 'payout.sent' && p.title
      ? `${base}.bodyTitle`
      : (kind === 'event.cancelled' ||
            kind === 'event.removed' ||
            kind === 'organizer.rejected' ||
            kind === 'booking.rejected' ||
            kind === 'market.day_cancelled' ||
            kind === 'stall.rejected' ||
            kind === 'stall.ended' ||
            kind.startsWith('verification.') ||
            kind === 'storefront.removed') &&
          p.reason
        ? `${base}.bodyReason`
        : `${base}.body`;
  // storefront.new_items: the title is the storefront's name.
  if (kind === 'storefront.new_items') {
    return { title: p.name || t('app.name'), body: t(`${base}.body` as MessageKey, vars) };
  }
  return {
    title: t(`${base}.title` as MessageKey),
    body: t(bodyKey as MessageKey, vars),
  };
}
