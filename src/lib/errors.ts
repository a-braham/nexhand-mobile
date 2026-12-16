/** Turn thrown errors into user-facing text, translating known API problem codes. */
import { ApiError } from './api';
import { isMessageKey, type MessageKey } from './i18n';

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function errorMessage(t: T, error: unknown): string {
  if (error instanceof ApiError) {
    const key = `error.${error.code}`;
    // Validation and state errors carry a specific `detail`; prefer it when there's no translation.
    if (isMessageKey(key)) return t(key);
    return error.detail || error.message || t('common.error');
  }
  if (error instanceof Error && error.message) return error.message;
  return t('common.error');
}
