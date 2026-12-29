/**
 * Chat, offers, public profiles, blocking and notifications (nexhand-api chat.rs,
 * notifications.rs). All behind login except public profiles.
 */
import { api } from './api';
import type {
  Conversation,
  ConversationList,
  ListResponse,
  Message,
  NotificationList,
  Offer,
  OfferResult,
  Page,
  PublicUser,
  UserLite,
} from './types';

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const conversations = {
  list: (params: { cursor?: string | null; limit?: number } = {}) =>
    api.get<ConversationList>(`/v1/conversations${query(params)}`),
  get: (id: string) => api.get<Conversation>(`/v1/conversations/${enc(id)}`),
  /** Start (or reopen) the chat about an item with its seller. */
  start: (itemId: string) => api.post<Conversation>(`/v1/items/${enc(itemId)}/conversations`),
  /** Newest first; `cursor` pages back in time. */
  messages: (id: string, params: { cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Message>>(`/v1/conversations/${enc(id)}/messages${query(params)}`),
  send: (id: string, body: string) => api.post<Message>(`/v1/conversations/${enc(id)}/messages`, { body }),
  markRead: (id: string) => api.post<void>(`/v1/conversations/${enc(id)}/read`),
};

export const offers = {
  make: (itemId: string, amount_rwf: number) =>
    api.post<OfferResult>(`/v1/items/${enc(itemId)}/offers`, { amount_rwf }),
  /** The other party answers the open offer with another price (API-M6.md §1) → the new offer. */
  counter: (id: string, amount_rwf: number) => api.post<Offer>(`/v1/offers/${enc(id)}/counter`, { amount_rwf }),
  accept: (id: string) => api.post<Offer>(`/v1/offers/${enc(id)}/accept`),
  decline: (id: string) => api.post<Offer>(`/v1/offers/${enc(id)}/decline`),
  withdraw: (id: string) => api.post<Offer>(`/v1/offers/${enc(id)}/withdraw`),
};

export const users = {
  /** Public profile; works without login and for members with no listings. Signed in, it
   * includes `blocked_by_me`. */
  get: (id: string) => api.get<PublicUser>(`/v1/users/${enc(id)}`),
  block: (id: string) => api.post<void>(`/v1/users/${enc(id)}/block`),
  unblock: (id: string) => api.delete<void>(`/v1/users/${enc(id)}/block`),
  blocked: () => api.get<ListResponse<UserLite>>('/v1/me/blocks'),
};

export const notificationsApi = {
  list: (params: { cursor?: string | null; limit?: number } = {}) =>
    api.get<NotificationList>(`/v1/notifications${query(params)}`),
  /** Omit `ids` to mark everything read. */
  markRead: (ids?: string[]) => api.post<void>('/v1/notifications/read', ids ? { ids } : {}),
  registerPushToken: (token: string, platform: string) =>
    api.post<void>('/v1/me/push-tokens', { token, platform }),
  removePushToken: (token: string) => api.delete<void>(`/v1/me/push-tokens/${enc(token)}`),
};

/**
 * The API reports offers past `expires_at` as `expired`; the deadline check only covers an
 * offer that expires while the thread is open.
 */
export function offerIsOpen(offer: Offer, now = Date.now()): boolean {
  return offer.status === 'pending' && new Date(offer.expires_at).getTime() > now;
}

/** Whose turn it is (API-M6.md §1): the member who made an open offer can only withdraw it; the other answers. */
export function offerIsMine(offer: Offer, meId: string): boolean {
  return offer.proposer_id === meId;
}

/** Whole hours left before an open offer expires (at least 1 while it's open). */
export function offerHoursLeft(offer: Offer, now = Date.now()): number {
  const ms = new Date(offer.expires_at).getTime() - now;
  return Math.max(1, Math.ceil(ms / 3_600_000));
}
