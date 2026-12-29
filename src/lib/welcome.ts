/**
 * The Welcome screen shows once, on the first launch of a guest (it never blocks browsing: "Browse first" closes it).
 * After that, guests reach log-in from the actions that need it.
 */
import { router } from 'expo-router';
import { useEffect } from 'react';

import { readDeviceValue, writeDeviceValue } from './storage';

const KEY = 'nexhand.welcomed';

export function markWelcomeSeen(): Promise<void> {
  return writeDeviceValue(KEY, '1');
}

/** Opens /welcome once for a guest, after the navigator is up. */
export function useWelcomeOnFirstLaunch(ready: boolean, signedIn: boolean) {
  useEffect(() => {
    if (!ready || signedIn) return;
    let cancelled = false;
    readDeviceValue(KEY).then((seen) => {
      if (cancelled || seen) return;
      setTimeout(() => {
        if (!cancelled) router.push('/welcome');
      }, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, signedIn]);
}
