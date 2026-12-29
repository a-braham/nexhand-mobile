/**
 * Runtime configuration from EXPO_PUBLIC_* variables (see .env.example).
 * On a physical device "localhost" is the phone itself — use your computer's LAN IP.
 */
const trim = (url: string) => url.replace(/\/+$/, '');

export const API_URL = trim(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080');

export const MEILI_HOST = trim(process.env.EXPO_PUBLIC_MEILI_HOST ?? 'http://localhost:7700');
export const MEILI_SEARCH_KEY = process.env.EXPO_PUBLIC_MEILI_SEARCH_KEY ?? '';
/** Optional index name prefix (e.g. `m6a_` for a branch API with its own indexes). Default: none. */
export const MEILI_INDEX_PREFIX = process.env.EXPO_PUBLIC_MEILI_INDEX_PREFIX ?? '';

/** Realtime WebSocket base, derived from the API URL (http → ws, https → wss). */
export const WS_URL = API_URL.replace(/^http/, 'ws');

/** The Nexhand website (organizer console: venues, pop-ups, tables). */
export const WEB_URL = trim(process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000');
