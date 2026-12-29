/** Member preferences (API-M6.md §6): notification categories. Theme lives in `theme.tsx`. */
import { api } from './api';
import type { NotificationPref, NotificationPrefs } from './types';

export const NOTIFICATION_CATEGORIES = ['messages', 'offers', 'listings', 'events', 'following', 'reviews'] as const;

export const notificationPrefs = {
  get: () => api.get<NotificationPrefs>('/v1/me/notification-preferences'),
  put: (data: NotificationPref[]) => api.put<NotificationPrefs>('/v1/me/notification-preferences', { data }),
};
