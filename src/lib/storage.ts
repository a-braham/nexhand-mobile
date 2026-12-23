import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The session (access + refresh token): Keychain/Keystore on phones via
 * expo-secure-store, localStorage on web (dev only).
 */
const KEY = 'nexhand.session';

export type Session = {
  accessToken: string;
  refreshToken: string;
};

export async function readSession(): Promise<Session | null> {
  const raw =
    Platform.OS === 'web'
      ? (globalThis.localStorage?.getItem(KEY) ?? null)
      : await SecureStore.getItemAsync(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.accessToken === 'string' && typeof parsed.refreshToken === 'string') {
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
    }
  } catch {
    // fall through: corrupt value is treated as logged out
  }
  return null;
}

export async function writeSession(session: Session | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (session) globalThis.localStorage?.setItem(KEY, JSON.stringify(session));
    else globalThis.localStorage?.removeItem(KEY);
    return;
  }
  if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session));
  else await SecureStore.deleteItemAsync(KEY);
}

/**
 * Small device-only preferences (e.g. a dismissed yard sale suggestion). Same backends as the
 * session; keys must be alphanumeric, ".", "-" or "_".
 */
export async function readDeviceValue(key: string): Promise<string | null> {
  try {
    return Platform.OS === 'web'
      ? (globalThis.localStorage?.getItem(key) ?? null)
      : await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function writeDeviceValue(key: string, value: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (value === null) globalThis.localStorage?.removeItem(key);
      else globalThis.localStorage?.setItem(key, value);
      return;
    }
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch {
    // best effort
  }
}
