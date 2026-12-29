/**
 * Markets and storefronts (API-M5.md): stalls (vendor and organizer side), market days, seller
 * verification, storefronts and follows. Browsing markets reads the Meilisearch `events` index
 * (`search.ts`); the market itself is an `Event` with `type: "market"` (`eventsApi.get`).
 */
import { api, ApiError } from './api';
import { errorMessage } from './errors';
import { isoToKigaliInputs, kigaliDateFromToday } from './events';
import { isMessageKey, type MessageKey } from './i18n';
import type {
  FollowState,
  MyStorefront,
  NewVerification,
  Page,
  PutStorefront,
  Recurrence,
  SaleEvent,
  Stall,
  StallAttachResult,
  StallListFilter,
  StallResult,
  StallStatus,
  Storefront,
  StorefrontCard,
  Verification,
} from './types';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export const stallsApi = {
  // Vendor
  /** Take a stall → the stall and the first month's payment (none when the stall type is free). */
  subscribe: (eventId: string, tableTypeId: string) =>
    api.post<StallResult>(`/v1/events/${enc(eventId)}/stalls`, { table_type_id: tableTypeId }),
  mine: (params: { status?: StallListFilter | null; cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Stall>>(`/v1/me/stalls${query(params)}`),
  get: (id: string) => api.get<Stall>(`/v1/stalls/${enc(id)}`),
  /** The open first-month payment, or a new one while the hold lasts (409 `stall_not_payable`). */
  pay: (id: string) => api.post<StallResult>(`/v1/stalls/${enc(id)}/pay`),
  /** The open renewal payment, or a new one (409 `not_renewable`). */
  renew: (id: string) => api.post<StallResult>(`/v1/stalls/${enc(id)}/renew`),
  cancel: (id: string, reason?: string) =>
    api.post<Stall>(`/v1/stalls/${enc(id)}/cancel`, { reason: reason || undefined }),
  resume: (id: string) => api.post<Stall>(`/v1/stalls/${enc(id)}/resume`),
  /** M6a (D11): the vendor sets `sign_name`, the organizer sets `number`; null clears. */
  patch: (id: string, body: { sign_name?: string | null; number?: string | null }) =>
    api.patch<Stall>(`/v1/stalls/${enc(id)}`, body),
  attach: (id: string, item_ids: string[]) =>
    api.post<StallAttachResult>(`/v1/stalls/${enc(id)}/items`, { item_ids }),
  detach: (id: string, itemId: string) => api.delete<Stall>(`/v1/stalls/${enc(id)}/items/${enc(itemId)}`),

  // Organizer
  forEvent: (eventId: string, params: { status?: StallStatus | null; cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<Stall>>(`/v1/events/${enc(eventId)}/stalls${query(params)}`),
  approve: (id: string) => api.post<Stall>(`/v1/stalls/${enc(id)}/approve`),
  reject: (id: string, reason: string) => api.post<Stall>(`/v1/stalls/${enc(id)}/reject`, { reason }),
  end: (id: string, reason: string) => api.post<Stall>(`/v1/stalls/${enc(id)}/end`, { reason }),
};

export const marketsApi = {
  /** My markets as an organizer (`GET /v1/me/events?type=market`, cursor). */
  mine: (params: { status: 'current' | 'past'; cursor?: string | null; limit?: number }) =>
    api.get<Page<SaleEvent>>(`/v1/me/events${query({ type: 'market', ...params })}`),
  /** Cancel one market day (`date`: YYYY-MM-DD, Kigali). */
  cancelDay: (eventId: string, date: string, reason?: string) =>
    api.post<SaleEvent>(`/v1/events/${enc(eventId)}/days/${enc(date)}/cancel`, { reason: reason || undefined }),
};

export const verificationApi = {
  /** The latest application, or null (404). */
  get: async (): Promise<Verification | null> => {
    try {
      return await api.get<Verification>('/v1/me/verification');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },
  apply: (body: NewVerification) => api.post<Verification>('/v1/me/verification', body),
};

export const storefrontsApi = {
  mine: () => api.get<MyStorefront>('/v1/me/storefront'),
  save: (body: PutStorefront) => api.put<MyStorefront>('/v1/me/storefront', body),
  close: () => api.delete<void>('/v1/me/storefront'),
  /** Public (login optional; signed in it fills `following`). 404 when not public. */
  get: (slug: string) => api.get<Storefront>(`/v1/storefronts/${enc(slug)}`),
  follow: (userId: string) => api.post<FollowState>(`/v1/users/${enc(userId)}/follow`),
  unfollow: (userId: string) => api.delete<FollowState>(`/v1/users/${enc(userId)}/follow`),
  following: (params: { cursor?: string | null; limit?: number } = {}) =>
    api.get<Page<StorefrontCard>>(`/v1/me/following${query(params)}`),
};

/** Text for errors from market, stall, storefront and verification endpoints. */
export function marketErrorMessage(t: T, error: unknown): string {
  if (error instanceof ApiError) {
    const key = `market.error.${error.code}`;
    if (isMessageKey(key)) return t(key, { detail: error.detail ?? '' });
  }
  return errorMessage(t, error);
}

/** System reason codes on stalls (`end_reason`, `rejected_reason`, `stall.ended` / `stall.rejected`). */
const STALL_REASONS: Record<string, MessageKey> = {
  unpaid: 'stall.endUnpaid',
  payment_timeout: 'stall.holdOver',
  market_ended: 'stall.endMarketEnded',
  approval_timeout: 'stall.approvalTimeout',
};

/** A stall reason in words: the system codes translated, anything else is the organizer's or staff's own text. */
export function stallReasonText(t: T, reason: string): string {
  const key = STALL_REASONS[reason];
  return key ? t(key) : reason;
}

// --- Storefront slugs ------------------------------------------------------------------------

/** 3–30 of a–z, 0–9 and single hyphens, not at the ends (the API also refuses reserved words). */
export function slugProblem(slug: string): boolean {
  return !/^[a-z0-9](?:[a-z0-9]|-(?!-)){1,28}[a-z0-9]$/.test(slug);
}

/** A slug suggestion from a name ("Aline's Corner" → "alines-corner"). */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
}

// --- Market days (Kigali calendar dates, "YYYY-MM-DD") ----------------------------------------

function parseDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** "Sat 21 Feb" (with the year when it isn't this year) for a Kigali date. */
export function formatDay(t: T, date: string | null | undefined): string {
  if (!date) return '';
  const d = parseDay(date);
  if (!d) return date;
  const thisYear = Number(kigaliDateFromToday(0).slice(0, 4));
  const base = `${t(`weekday.${d.getUTCDay()}` as MessageKey)} ${d.getUTCDate()} ${t(`month.${d.getUTCMonth()}` as MessageKey)}`;
  return d.getUTCFullYear() === thisYear ? base : `${base} ${d.getUTCFullYear()}`;
}

/** "21 Feb" (with the year when it isn't this year). */
function formatShortDay(t: T, date: string): string {
  const d = parseDay(date);
  if (!d) return date;
  const thisYear = Number(kigaliDateFromToday(0).slice(0, 4));
  const base = `${d.getUTCDate()} ${t(`month.${d.getUTCMonth()}` as MessageKey)}`;
  return d.getUTCFullYear() === thisYear ? base : `${base} ${d.getUTCFullYear()}`;
}

/** "Saturday", "Saturday and Sunday", "Monday, Wednesday and Friday". */
function weekdayList(t: T, weekdays: number[]): string {
  const names = [...new Set(weekdays)]
    .sort((a, b) => a - b)
    .map((iso) => t(`weekdayLong.${iso % 7}` as MessageKey));
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} ${t('market.rule.and')} ${names[names.length - 1]}`;
}

/**
 * The weekly rule in plain words: "Every Saturday, 07:00–16:00, until 21 Feb" (or "Every 2 weeks on
 * Saturday …", "… from 3 Jan, until 21 Feb" when it hasn't started).
 */
export function formatRecurrence(t: T, rule: Recurrence): string {
  const days = weekdayList(t, rule.weekdays);
  const every = rule.every_weeks ?? 1;
  const parts = [
    every > 1 ? t('market.rule.everyN', { n: every, days }) : t('market.rule.weekly', { days }),
    `${rule.start_time}–${rule.end_time}`,
  ];
  if (rule.first_day > kigaliDateFromToday(0)) parts.push(t('market.rule.from', { date: formatShortDay(t, rule.first_day) }));
  parts.push(t('market.rule.until', { date: formatShortDay(t, rule.last_day) }));
  return parts.join(', ');
}

export type MarketDay = {
  date: string;
  session: { starts_at: string; ends_at: string } | null;
  cancelled: boolean;
};

/**
 * The market's coming days, the cancelled ones (`recurrence.skip`) included and marked, soonest
 * first. A day that is running counts as coming.
 */
export function upcomingMarketDays(event: Pick<SaleEvent, 'schedule' | 'recurrence'>, now: number, limit = 8): MarketDay[] {
  const today = kigaliDateFromToday(0);
  const days: MarketDay[] = event.schedule
    .filter((s) => new Date(s.ends_at).getTime() > now)
    .map((s) => ({ date: isoToKigaliInputs(s.starts_at).date, session: s, cancelled: false }));
  const lastDay = event.recurrence?.last_day ?? '9999-12-31';
  for (const date of event.recurrence?.skip ?? []) {
    if (date >= today && date <= lastDay && !days.some((d) => d.date === date)) {
      days.push({ date, session: null, cancelled: true });
    }
  }
  return days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, limit);
}
