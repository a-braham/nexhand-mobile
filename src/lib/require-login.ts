/**
 * Guests can browse; actions (sell, save, message, offer, report, …) ask them to log in.
 * The login screen is a modal over the current screen, so closing it returns the user to
 * where they were, and the action they tried runs once they are logged in.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';

let pending: { owner: object; action: () => void } | null = null;

/** Called by the login screen when it closes without logging in. */
export function cancelPendingLogin() {
  pending = null;
}

/**
 * `requireLogin(action)` runs `action` now when logged in; otherwise opens the login
 * screen and runs it right after login (from this screen, which is then back on top).
 */
export function useRequireLogin() {
  const { user } = useAuth();
  const [owner] = useState(() => ({}));
  const loggedIn = !!user;

  useEffect(() => {
    if (loggedIn && pending?.owner === owner) {
      const { action } = pending;
      pending = null;
      action();
    }
  }, [loggedIn, owner]);

  return useCallback(
    (action: () => void = () => undefined) => {
      if (loggedIn) {
        action();
        return;
      }
      pending = { owner, action };
      router.push('/login');
    },
    [loggedIn, owner]
  );
}
