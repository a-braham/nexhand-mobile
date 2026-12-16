/**
 * Seller listings, fees, payments, favorites and reports (API-M1.md, member endpoints).
 * Everything here goes through the API (Postgres); browsing uses `search.ts`.
 */
import { api } from './api';
import type {
  CreateItem,
  FavoriteCard,
  Item,
  ItemStatus,
  ListingQuote,
  ListingResult,
  ListResponse,
  Page,
  PatchItem,
  Payment,
  Pricing,
  ReportReason,
  ReportTarget,
} from './types';

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const listings = {
  create: (body: CreateItem) => api.post<Item>('/v1/items', body),
  mine: (params: { status?: ItemStatus | null; cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Item>>(`/v1/me/items${query(params)}`),
  get: (id: string) => api.get<Item>(`/v1/items/${enc(id)}`),
  update: (id: string, body: PatchItem) => api.patch<Item>(`/v1/items/${enc(id)}`, body),
  remove: (id: string) => api.delete<void>(`/v1/items/${enc(id)}`),
  setStock: (id: string, quantity_available: number, quantity_total?: number) =>
    api.patch<Item>(`/v1/items/${enc(id)}/stock`, { quantity_available, quantity_total }),
  markSold: (id: string) => api.post<Item>(`/v1/items/${enc(id)}/mark-sold`),
  quote: (id: string) => api.get<ListingQuote>(`/v1/items/${enc(id)}/listing-quote`),
  publish: (id: string) => api.post<ListingResult>(`/v1/items/${enc(id)}/publish`),
  renew: (id: string) => api.post<ListingResult>(`/v1/items/${enc(id)}/renew`),
  bandUpgrade: (id: string, price_rwf: number) =>
    api.post<ListingResult>(`/v1/items/${enc(id)}/band-upgrade`, { price_rwf }),
  boost: (item_id: string, days: number) => api.post<ListingResult>('/v1/boosts', { item_id, days }),
};

export const payments = {
  list: (params: { cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Payment>>(`/v1/payments${query(params)}`),
  get: (id: string) => api.get<Payment>(`/v1/payments/${enc(id)}`),
  submitTransactionId: (id: string, transaction_id: string, payer_phone?: string) =>
    api.post<Payment>(`/v1/payments/${enc(id)}/transaction-id`, {
      transaction_id,
      payer_phone: payer_phone || undefined,
    }),
  /** MoMo Open API: send a payment prompt to the payer's phone (defaults to the account phone). */
  requestToPay: (id: string, payer_phone?: string) =>
    api.post<Payment>(`/v1/payments/${enc(id)}/request-to-pay`, { payer_phone: payer_phone || undefined }),
  /** Dev only (PAYMENTS_PROVIDER=mock). */
  simulate: (id: string, outcome: 'confirm' | 'fail') =>
    api.post<Payment>(`/v1/payments/${enc(id)}/simulate`, { outcome }),
};

export const pricing = {
  get: () => api.get<Pricing>('/v1/pricing', { auth: false }),
};

export const favorites = {
  list: () => api.get<ListResponse<FavoriteCard>>('/v1/me/favorites'),
  add: (itemId: string) => api.put<void>(`/v1/items/${enc(itemId)}/favorite`),
  remove: (itemId: string) => api.delete<void>(`/v1/items/${enc(itemId)}/favorite`),
};

export const reports = {
  create: (body: { target_type: ReportTarget; target_id: string; reason: ReportReason; details?: string }) =>
    api.post<{ id: string }>('/v1/reports', body),
};

/** `tel:` URL for a USSD code: `#` must be encoded or the dialer drops everything after it. */
export function ussdUrl(ussd: string): string {
  return `tel:${ussd.replace(/#/g, '%23')}`;
}

/** Statuses a seller can edit (API-M1.md, PatchItem rules). */
export function isEditable(status: ItemStatus): boolean {
  return !['sold', 'archived', 'removed'].includes(status);
}
