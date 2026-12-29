/**
 * Public profiles (`GET /v1/users/{id}`) for compact reputation rows (checkout seller groups), cached per
 * session so a cart with several lines from one seller asks once.
 */
import { useEffect, useState } from 'react';

import { users } from './chat';
import type { PublicUser } from './types';

const cache = new Map<string, Promise<PublicUser | null>>();

export function loadPublicUser(id: string): Promise<PublicUser | null> {
  let pending = cache.get(id);
  if (!pending) {
    pending = users.get(id).catch(() => {
      cache.delete(id);
      return null;
    });
    cache.set(id, pending);
  }
  return pending;
}

/** The member's public profile, or null while loading (or if it can't be loaded: reputation is optional). */
export function usePublicUser(id: string | null | undefined): PublicUser | null {
  const [state, setState] = useState<{ id: string; user: PublicUser | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    loadPublicUser(id).then((user) => {
      if (!cancelled) setState({ id, user });
    });
    return () => {
      cancelled = true;
    };
  }, [id]);
  return state && state.id === id ? state.user : null;
}
