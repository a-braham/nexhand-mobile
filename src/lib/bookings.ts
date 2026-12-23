/**
 * Pop-ups and organizers (API-M4.md): table bookings (seller and organizer side), check-in, and
 * the organizer application. Browsing pop-ups reads the Meilisearch `events` index (`search.ts`);
 * the pop-up itself is an `Event` (`eventsApi.get`).
 */
import * as WebBrowser from 'expo-web-browser';

import { api, ApiError } from './api';
import { WEB_URL } from './config';
import { errorMessage } from './errors';
import { isMessageKey, type MessageKey } from './i18n';
import type {
  Booking,
  BookingAttachResult,
  BookingListFilter,
  BookingResult,
  BookingStatus,
  NewApplication,
  OrganizerApplication,
  Page,
  SaleEvent,
} from './types';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const bookingsApi = {
  // Seller
  book: (eventId: string, tableTypeId: string) =>
    api.post<BookingResult>(`/v1/events/${enc(eventId)}/bookings`, { table_type_id: tableTypeId }),
  mine: (params: { status?: BookingListFilter | null; cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Booking>>(`/v1/me/bookings${query(params)}`),
  get: (id: string) => api.get<Booking>(`/v1/bookings/${enc(id)}`),
  /** Seller, or the organizer (then always a full refund). */
  cancel: (id: string, reason?: string) =>
    api.post<Booking>(`/v1/bookings/${enc(id)}/cancel`, { reason: reason || undefined }),
  attach: (id: string, item_ids: string[]) =>
    api.post<BookingAttachResult>(`/v1/bookings/${enc(id)}/items`, { item_ids }),
  detach: (id: string, itemId: string) => api.delete<Booking>(`/v1/bookings/${enc(id)}/items/${enc(itemId)}`),
  contest: (id: string, details: string) => api.post<Booking>(`/v1/bookings/${enc(id)}/contest`, { details }),

  // Organizer
  forEvent: (eventId: string, params: { status?: BookingStatus | null; cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Booking>>(`/v1/events/${enc(eventId)}/bookings${query(params)}`),
  approve: (id: string) => api.post<Booking>(`/v1/bookings/${enc(id)}/approve`),
  reject: (id: string, reason: string) => api.post<Booking>(`/v1/bookings/${enc(id)}/reject`, { reason }),
  /** Exactly one of `code` (6 digits) or `qr` (the scanned text). */
  checkIn: (eventId: string, body: { code: string } | { qr: string }) =>
    api.post<Booking>(`/v1/events/${enc(eventId)}/check-in`, body),
};

/** My pop-ups as an organizer: `GET /v1/me/events` has no type filter, so this follows the cursor and keeps `pop_up`. */
export async function myPopUps(status: 'current' | 'past'): Promise<SaleEvent[]> {
  const all: SaleEvent[] = [];
  let cursor: string | null | undefined = null;
  for (let page = 0; page < 10; page++) {
    const res: Page<SaleEvent> = await api.get<Page<SaleEvent>>(`/v1/me/events${query({ status, cursor, limit: 50 })}`);
    all.push(...res.data.filter((e) => e.type === 'pop_up'));
    cursor = res.next_cursor;
    if (!cursor) break;
  }
  return all;
}

export const organizerApi = {
  /** The latest application, or null (404). */
  application: async (): Promise<OrganizerApplication | null> => {
    try {
      return await api.get<OrganizerApplication>('/v1/me/organizer-application');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },
  apply: (body: NewApplication) => api.post<OrganizerApplication>('/v1/me/organizer-application', body),
};

/** Text for errors from booking / pop-up endpoints: specific wording first, then the generic one. */
export function bookingErrorMessage(t: T, error: unknown): string {
  if (error instanceof ApiError) {
    const key = `booking.error.${error.code}`;
    if (isMessageKey(key)) return t(key, { detail: error.detail ?? '' });
  }
  return errorMessage(t, error);
}

/** The four check-in failures the organizer must be able to tell apart (API-M4.md §4). */
export const CHECK_IN_ERRORS = ['code_not_found', 'already_checked_in', 'check_in_closed', 'not_confirmed'] as const;

/** `nexhand://check-in/<booking_id>/<code>` → its parts; null for anything else. */
export function parseCheckInQr(text: string): { bookingId: string; code: string } | null {
  const match = /^nexhand:\/\/check-in\/([0-9a-fA-F-]{36})\/(\d{6})$/.exec(text.trim());
  return match ? { bookingId: match[1], code: match[2] } : null;
}

/** Where a pop-up or yard sale opens, by type. */
export function eventPath(type: string | null | undefined): '/pop-up/[id]' | '/yard-sale/[id]' {
  return type === 'pop_up' ? '/pop-up/[id]' : '/yard-sale/[id]';
}

/** Venues, pop-up creation and table types are edited on the web console (not in the app). */
export function openOrganizerConsole(path = '/organizer'): void {
  WebBrowser.openBrowserAsync(`${WEB_URL}${path}`).catch(() => undefined);
}
