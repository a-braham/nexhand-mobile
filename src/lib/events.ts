/**
 * Yard sales (API-M3.md): host endpoints, RSVPs, the bundle suggestion, and helpers for
 * schedules in Kigali time. Everything here goes through the API; browsing yard sales
 * reads the `events` index in `search.ts`.
 */
import { api, ApiError } from './api';
import { errorMessage } from './errors';
import { isMessageKey, type MessageKey } from './i18n';
import { readDeviceValue, writeDeviceValue } from './storage';
import type {
  AttachFailureReason,
  AttachResult,
  CreateEvent,
  EventListFilter,
  EventPublishResult,
  EventSession,
  Item,
  ItemStatus,
  ListResponse,
  Page,
  PatchEvent,
  SaleEvent,
  YardSaleSuggestion,
} from './types';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

/** Items a host can attach (API-M3.md "Items"). */
export const ATTACHABLE_STATUSES: ItemStatus[] = ['draft', 'active', 'expired'];

export const eventsApi = {
  // Host
  create: (body: CreateEvent) => api.post<SaleEvent>('/v1/events', body),
  /** `type` filters server-side (pop-ups are listed under Organizer). */
  mine: (
    params: { type?: 'yard_sale' | 'pop_up' | 'market'; status?: EventListFilter | null; cursor?: string | null; limit?: number } = {}
  ) =>
    api.get<Page<SaleEvent>>(`/v1/me/events${query(params)}`),
  update: (id: string, body: PatchEvent) => api.patch<SaleEvent>(`/v1/events/${enc(id)}`, body),
  remove: (id: string) => api.delete<void>(`/v1/events/${enc(id)}`),
  attach: (id: string, item_ids: string[]) =>
    api.post<AttachResult>(`/v1/events/${enc(id)}/items`, { item_ids }),
  detach: (id: string, itemId: string) => api.delete<SaleEvent>(`/v1/events/${enc(id)}/items/${enc(itemId)}`),
  publish: (id: string) => api.post<EventPublishResult>(`/v1/events/${enc(id)}/publish`),
  setOpen: (id: string, open: boolean) => api.post<SaleEvent>(`/v1/events/${enc(id)}/open`, { open }),
  cancel: (id: string, reason?: string) =>
    api.post<SaleEvent>(`/v1/events/${enc(id)}/cancel`, { reason: reason || undefined }),
  /** The items at one of my yard sales (`GET /v1/me/items?event_id=`). */
  items: (id: string, cursor?: string | null) =>
    api.get<Page<Item>>(`/v1/me/items${query({ event_id: id, cursor, limit: 100 })}`),
  /** My items in one status, for the attach picker. */
  myItems: (status: ItemStatus, cursor?: string | null) =>
    api.get<Page<Item>>(`/v1/me/items${query({ status, cursor, limit: 100 })}`),
  suggestion: () => api.get<YardSaleSuggestion>('/v1/me/yard-sale-suggestion'),
  /** Every item at one of my yard sales (follows the cursor; at most `max_items`, 200). */
  allItems: async (id: string): Promise<Item[]> => {
    const all: Item[] = [];
    let cursor: string | null | undefined = null;
    for (let page = 0; page < 10; page++) {
      const res: Page<Item> = await eventsApi.items(id, cursor);
      all.push(...res.data);
      cursor = res.next_cursor;
      if (!cursor) break;
    }
    return all;
  },
  /** My items in the statuses a host can attach (draft, active, expired). */
  attachable: async (): Promise<Item[]> => {
    const pages = await Promise.all(ATTACHABLE_STATUSES.map((status) => eventsApi.myItems(status)));
    return pages.flatMap((p) => p.data);
  },

  // Members (login optional for `get`; the address follows the privacy rule)
  get: (id: string) => api.get<SaleEvent>(`/v1/events/${enc(id)}`),
  rsvp: (id: string) => api.post<SaleEvent>(`/v1/events/${enc(id)}/rsvp`),
  unrsvp: (id: string) => api.delete<void>(`/v1/events/${enc(id)}/rsvp`),
  rsvps: () => api.get<ListResponse<SaleEvent>>('/v1/me/rsvps'),
};

export const ATTACH_REASONS: AttachFailureReason[] = ['not_found', 'not_attachable', 'at_other_event', 'limit'];

export function attachReason(t: T, reason: string): string {
  const key = `yardSale.attachReason.${reason}`;
  return isMessageKey(key) ? t(key) : reason;
}

/** Text for errors from yard sale endpoints: event-specific wording first, then the generic one. */
export function eventErrorMessage(t: T, error: unknown): string {
  if (error instanceof ApiError) {
    const key = `yardSale.error.${error.code}`;
    if (isMessageKey(key)) return t(key, { detail: error.detail ?? '' });
  }
  return errorMessage(t, error);
}

// --- Kigali time (Africa/Kigali is UTC+2 all year, no daylight saving) -------------------

const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;

function toMs(value: string | number): number {
  // Meilisearch documents carry unix seconds; the API ISO strings.
  return typeof value === 'number' ? value * 1000 : new Date(value).getTime();
}

/** A Date whose UTC fields are the wall-clock time in Kigali. */
function kigali(value: string | number): Date {
  return new Date(toMs(value) + KIGALI_OFFSET_MS);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Sat" (localized). */
export function kigaliWeekday(t: T, value: string | number): string {
  return t(`weekday.${kigali(value).getUTCDay()}` as MessageKey);
}

/** "Sat 20 Dec" (localized, Kigali). */
export function formatKigaliDay(t: T, value: string | number): string {
  const d = kigali(value);
  return `${t(`weekday.${d.getUTCDay()}` as MessageKey)} ${d.getUTCDate()} ${t(`month.${d.getUTCMonth()}` as MessageKey)}`;
}

/** "08:00" (Kigali). */
export function formatKigaliTime(value: string | number): string {
  const d = kigali(value);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function sameKigaliDay(a: string | number, b: string | number): boolean {
  const x = kigali(a);
  const y = kigali(b);
  return x.getUTCFullYear() === y.getUTCFullYear() && x.getUTCMonth() === y.getUTCMonth() && x.getUTCDate() === y.getUTCDate();
}

/** "Sat 20 Dec · 08:00–17:00", or both days when a session runs past midnight. */
export function formatSession(t: T, session: { starts_at: string | number; ends_at: string | number }): string {
  const { starts_at: start, ends_at: end } = session;
  if (sameKigaliDay(start, end)) {
    return `${formatKigaliDay(t, start)} · ${formatKigaliTime(start)}–${formatKigaliTime(end)}`;
  }
  return `${formatKigaliDay(t, start)} ${formatKigaliTime(start)} – ${formatKigaliDay(t, end)} ${formatKigaliTime(end)}`;
}

/** Kigali date + time typed by the host ("2026-12-26", "08:00") → ISO (UTC); null when invalid. */
export function kigaliToIso(date: string, time: string): string | null {
  const dm = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date.trim());
  const tm = /^(\d{1,2})[:.h](\d{2})$/.exec(time.trim());
  if (!dm || !tm) return null;
  const [y, mo, d] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  const [h, mi] = [Number(tm[1]), Number(tm[2])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi) - KIGALI_OFFSET_MS;
  // Reject dates that rolled over (e.g. 31 February).
  const check = kigali(new Date(ms).toISOString());
  if (check.getUTCDate() !== d || check.getUTCMonth() !== mo - 1) return null;
  return new Date(ms).toISOString();
}

/** ISO → the Kigali date and time fields of the schedule editor. */
export function isoToKigaliInputs(iso: string): { date: string; time: string } {
  const d = kigali(iso);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

/** Today in Kigali as "YYYY-MM-DD", plus `days`. */
export function kigaliDateFromToday(days: number): string {
  const d = kigali(Date.now() / 1000 + days * 86400);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** One row of the schedule editor. An end time at or before the start means the next day. */
export type SessionDraft = { date: string; start: string; end: string };

export const MAX_SESSIONS = 3;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Turn the editor rows into sessions, checking what the app can check (API-M3.md "Schedule"):
 * 1–3 sessions, each 1–14 h, in order and not overlapping, within `maxDays` calendar days.
 * The API has the last word (`422 schedule_invalid` with the reason).
 */
export function buildSchedule(
  t: T,
  rows: SessionDraft[],
  maxDays: number
): { sessions: EventSession[]; problems: string[] } {
  const problems: string[] = [];
  const sessions: EventSession[] = [];
  if (rows.length < 1 || rows.length > MAX_SESSIONS) problems.push(t('yardSale.schedule.err.count', { max: MAX_SESSIONS }));
  rows.forEach((row, index) => {
    const n = index + 1;
    const start = kigaliToIso(row.date, row.start);
    let end = kigaliToIso(row.date, row.end);
    if (!start || !end) {
      problems.push(t('yardSale.schedule.err.format', { n }));
      return;
    }
    if (new Date(end).getTime() <= new Date(start).getTime()) {
      end = new Date(new Date(end).getTime() + 24 * HOUR_MS).toISOString();
    }
    const hours = (new Date(end).getTime() - new Date(start).getTime()) / HOUR_MS;
    if (hours < 1 || hours > 14) problems.push(t('yardSale.schedule.err.length', { n }));
    sessions.push({ starts_at: start, ends_at: end });
  });
  for (let i = 1; i < sessions.length; i++) {
    if (new Date(sessions[i].starts_at).getTime() < new Date(sessions[i - 1].ends_at).getTime()) {
      problems.push(t('yardSale.schedule.err.order'));
      break;
    }
  }
  if (sessions.length > 1 && problems.length === 0) {
    const firstDay = kigali(sessions[0].starts_at);
    const lastDay = kigali(sessions[sessions.length - 1].starts_at);
    const dayIndex = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / (24 * HOUR_MS);
    if (dayIndex(lastDay) - dayIndex(firstDay) >= maxDays) {
      problems.push(t('yardSale.schedule.err.days', { days: maxDays }));
    }
  }
  if (sessions.length && new Date(sessions[sessions.length - 1].ends_at).getTime() <= Date.now()) {
    problems.push(t('yardSale.schedule.err.past'));
  }
  return { sessions, problems };
}

// --- Bundle suggestion: dismissal is kept on this device ---------------------------------

const SUGGESTION_KEY = 'nexhand.yardSaleSuggestion.dismissed';

function signature(ids: string[]): string {
  return [...ids].sort().join(',');
}

/** True when this exact suggestion (same items) was dismissed on this device. */
export async function isSuggestionDismissed(ids: string[]): Promise<boolean> {
  return (await readDeviceValue(SUGGESTION_KEY)) === signature(ids);
}

export function dismissSuggestion(ids: string[]): Promise<void> {
  return writeDeviceValue(SUGGESTION_KEY, signature(ids));
}
