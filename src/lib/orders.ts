/**
 * Buyer Protection (API-M2.md): cart, checkout, orders, disputes and payouts.
 * Everything here is behind login and goes through the API.
 */
import { api } from './api';
import type {
  Cart,
  CheckoutResult,
  Dispute,
  DisputeReason,
  Fulfillment,
  ListResponse,
  Order,
  OrderRole,
  Page,
  Payment,
  Payout,
  PayoutMethod,
  Pricing,
} from './types';

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const cartApi = {
  get: () => api.get<Cart>('/v1/cart'),
  /** Adds the item or updates its line. An accepted offer's price applies automatically. */
  add: (item_id: string, quantity?: number) => api.post<Cart>('/v1/cart/items', { item_id, quantity }),
  setQuantity: (lineId: string, quantity: number) =>
    api.patch<Cart>(`/v1/cart/items/${enc(lineId)}`, { quantity }),
  remove: (lineId: string) => api.delete<Cart>(`/v1/cart/items/${enc(lineId)}`),
};

/**
 * `POST /v1/checkout`. The same `idempotencyKey` must be reused when retrying after a
 * network error (the API then returns the first answer instead of buying twice).
 */
export function checkout(
  idempotencyKey: string,
  body: { line_ids?: string[]; fulfillment?: Record<string, Fulfillment> }
) {
  return api.post<CheckoutResult>('/v1/checkout', body, { headers: { 'Idempotency-Key': idempotencyKey } });
}

/** A fresh idempotency key (UUID v4 shape; crypto.randomUUID where available). */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export type OrderFilter = 'open' | 'done';

/**
 * The buyer's pickup QR (`Order.pickup_qr`): `nexhand://pickup/<order_id>/<token>` (API-M6.md §7.3). Returns the
 * order id and token, or null for anything else (another app's code, a URL), so a mis-scan is caught before the API.
 */
export function parsePickupQr(text: string): { orderId: string; token: string } | null {
  const match = /^nexhand:\/\/pickup\/([0-9a-fA-F-]{36})\/([A-Za-z0-9_-]+)$/.exec(text.trim());
  return match ? { orderId: match[1].toLowerCase(), token: match[2] } : null;
}

export const ordersApi = {
  list: (params: { role: OrderRole; status?: OrderFilter | string; cursor?: string | null; limit?: number }) =>
    api.get<Page<Order>>(`/v1/orders${query(params)}`),
  get: (id: string) => api.get<Order>(`/v1/orders/${enc(id)}`),
  /** The open payment again (or a new one) while the hold lasts. */
  pay: (id: string) => api.post<Payment>(`/v1/orders/${enc(id)}/pay`),
  /** Seller at handover: the buyer's 6-digit `code`, or the scanned `qr` text (API-M6.md §7.3). Same lock for both. */
  handover: (id: string, body: { code: string } | { qr: string }) =>
    api.post<Order>(`/v1/orders/${enc(id)}/handover`, body),
  delivered: (id: string) => api.post<Order>(`/v1/orders/${enc(id)}/delivered`),
  confirm: (id: string) => api.post<Order>(`/v1/orders/${enc(id)}/confirm`),
  cancel: (id: string, reason?: string) =>
    api.post<Order>(`/v1/orders/${enc(id)}/cancel`, { reason: reason || undefined }),
};

export const disputesApi = {
  open: (orderId: string, body: { reason: DisputeReason; details: string; photos?: string[] }) =>
    api.post<Dispute>(`/v1/orders/${enc(orderId)}/disputes`, body),
  get: (id: string) => api.get<Dispute>(`/v1/disputes/${enc(id)}`),
  reply: (id: string, body: string, photos?: string[]) =>
    api.post<Dispute>(`/v1/disputes/${enc(id)}/messages`, { body, photos: photos?.length ? photos : undefined }),
};

export const payoutsApi = {
  method: () => api.get<PayoutMethod>('/v1/me/payout-method'),
  setMethod: (msisdn: string) => api.put<PayoutMethod>('/v1/me/payout-method', { msisdn }),
  list: () => api.get<ListResponse<Payout>>('/v1/me/payouts'),
};

/** Protection fee for an order price (GET /v1/pricing → protection), for previews only. */
export function protectionFee(pricing: Pricing | undefined, priceRwf: number): number | null {
  if (!pricing) return null;
  const { percent_bps, min_rwf, cap_rwf } = pricing.protection;
  const fee = Math.floor((priceRwf * percent_bps) / 10_000);
  return Math.min(cap_rwf, Math.max(min_rwf, fee));
}

/** "mm:ss" (or "h:mm:ss") until `iso`; 0 when past. */
export function remainingMs(iso: string | null | undefined, now: number): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, t - now);
}

export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Results of the last checkout, so the summary screen can show them without a refetch. */
const checkouts = new Map<string, CheckoutResult>();
export function rememberCheckout(result: CheckoutResult) {
  checkouts.set(result.checkout_id, result);
}
export function recalledCheckout(id: string): CheckoutResult | undefined {
  return checkouts.get(id);
}
