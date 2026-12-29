/** Reviews after completed orders (API-M6.md §2): leave one, reply once, list a seller's. */
import { api } from './api';
import type { Review, UserReviews } from './types';

const enc = encodeURIComponent;

export const reviewsApi = {
  /** Public, newest first; hidden reviews are left out. 404 for suspended or deleted members. */
  forUser: (userId: string, params: { cursor?: string | null; limit?: number } = {}) => {
    const parts: string[] = [];
    if (params.cursor) parts.push(`cursor=${enc(params.cursor)}`);
    if (params.limit) parts.push(`limit=${params.limit}`);
    return api.get<UserReviews>(`/v1/users/${enc(userId)}/reviews${parts.length ? `?${parts.join('&')}` : ''}`, {
      auth: false,
    });
  },
  /** Buyer, once, within `reviews.window_days` of completion. 409 not_completed / review_closed / already_reviewed. */
  create: (orderId: string, body: { rating: number; body?: string }) =>
    api.post<Review>(`/v1/orders/${enc(orderId)}/review`, body),
  /** The order's seller, once. 409 already_replied. */
  reply: (reviewId: string, body: string) => api.post<Review>(`/v1/reviews/${enc(reviewId)}/reply`, { body }),
};

/** Whole days left to review an order completed at `completedAt` (null when unknown). */
export function reviewDaysLeft(completedAt: string | null | undefined, windowDays: number, now = Date.now()): number | null {
  if (!completedAt) return null;
  const start = new Date(completedAt).getTime();
  if (Number.isNaN(start)) return null;
  const end = start + windowDays * 24 * 3600 * 1000;
  return Math.max(0, Math.ceil((end - now) / (24 * 3600 * 1000)));
}
