/** Display helpers. Money is always whole RWF (SPEC.md §10). */
import type { Locale } from './types';

export function formatRwf(amount: number): string {
  const digits = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${digits} RWF`;
}

/** Parse a typed price ("12,000", "12 000") into whole RWF; null when empty/invalid. */
export function parseRwf(input: string): number | null {
  const digits = input.replace(/[\s,.]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits);
}

export function formatDate(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString(locale === 'rw' ? 'rw-RW' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatDateTime(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${formatDate(iso, locale)} ${time}`;
}

/** "14:05" today, otherwise the date and time. */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Short relative-ish stamp for lists: time today, otherwise the date. */
export function formatStamp(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toDateString() === new Date().toDateString() ? formatTime(iso) : formatDate(iso, locale);
}
