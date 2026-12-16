/**
 * Runtime configuration from EXPO_PUBLIC_* variables (see .env.example).
 * On a physical device "localhost" is the phone itself — use your computer's LAN IP.
 */
const trim = (url: string) => url.replace(/\/+$/, '');

export const API_URL = trim(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080');

export const MEILI_HOST = trim(process.env.EXPO_PUBLIC_MEILI_HOST ?? 'http://localhost:7700');
export const MEILI_SEARCH_KEY = process.env.EXPO_PUBLIC_MEILI_SEARCH_KEY ?? '';
