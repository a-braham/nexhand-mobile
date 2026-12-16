/**
 * Saved items (favorites). The ids are loaded once from GET /v1/me/favorites so
 * item screens know whether the heart is filled; toggling is optimistic.
 */
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useAuth } from './auth';
import { favorites as favoritesApi } from './listings';

type FavoritesState = {
  ids: ReadonlySet<string>;
  isSaved: (itemId: string) => boolean;
  /** Returns the new saved state. Throws (and rolls back) on failure. */
  toggle: (itemId: string) => Promise<boolean>;
  refresh: () => Promise<void>;
};

const FavoritesContext = createContext<FavoritesState | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  // Ids are kept per user so a previous account's favorites never show after switching.
  const [state, setState] = useState<{ owner: string | null; ids: ReadonlySet<string> }>({
    owner: null,
    ids: new Set(),
  });
  const ids = useMemo(() => (state.owner === userId ? state.ids : new Set<string>()), [state, userId]);
  const setIds = useCallback(
    (update: (current: ReadonlySet<string>) => ReadonlySet<string>) =>
      setState((s) => ({ owner: userId, ids: update(s.owner === userId ? s.ids : new Set()) })),
    [userId]
  );

  const refresh = useCallback(async () => {
    if (!userId) return;
    const res = await favoritesApi.list();
    setState({ owner: userId, ids: new Set(res.data.map((f) => f.item_id)) });
  }, [userId]);

  // Load whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    favoritesApi.list().then(
      (res) => {
        if (!cancelled) setState({ owner: userId, ids: new Set(res.data.map((f) => f.item_id)) });
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const toggle = useCallback(
    async (itemId: string) => {
      const wasSaved = ids.has(itemId);
      const apply = (saved: boolean) =>
        setIds((current) => {
          const next = new Set(current);
          if (saved) next.add(itemId);
          else next.delete(itemId);
          return next;
        });
      apply(!wasSaved);
      try {
        if (wasSaved) await favoritesApi.remove(itemId);
        else await favoritesApi.add(itemId);
        return !wasSaved;
      } catch (error) {
        apply(wasSaved);
        throw error;
      }
    },
    [ids, setIds]
  );

  const value = useMemo(
    () => ({ ids, isSaved: (id: string) => ids.has(id), toggle, refresh }),
    [ids, toggle, refresh]
  );
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  const context = useContext(FavoritesContext);
  if (!context) throw new Error('useFavorites must be used inside FavoritesProvider');
  return context;
}
