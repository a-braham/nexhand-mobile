/**
 * The member's cart (API-M2.md "Cart"), shared so the header icon shows the count.
 * Refetched on login, after every realtime (re)connect, and when an offer is accepted
 * (the API puts the item in the buyer's cart at the agreed price).
 */
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useAuth } from './auth';
import { cartApi } from './orders';
import { useRealtimeEvent } from './realtime';
import type { Cart } from './types';

type CartState = {
  cart: Cart | null;
  count: number;
  refresh: () => Promise<Cart | null>;
  /** Use a cart the API just returned (add / update / remove). */
  set: (cart: Cart) => void;
};

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ owner: string | null; cart: Cart | null }>({ owner: null, cart: null });

  const refresh = useCallback(async () => {
    if (!userId) return null;
    try {
      const cart = await cartApi.get();
      setState({ owner: userId, cart });
      return cart;
    } catch {
      return null;
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    cartApi.get().then(
      (cart) => {
        if (!cancelled) setState({ owner: userId, cart });
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useRealtimeEvent((event) => {
    if (!userId) return;
    if (event.type === 'resync') refresh();
    else if (event.type === 'notification.new' && event.notification.kind === 'offer.accepted') refresh();
    else if (event.type === 'order.updated') refresh();
  });

  const set = useCallback((cart: Cart) => setState({ owner: userId, cart }), [userId]);
  const cart = state.owner === userId && userId ? state.cart : null;

  const value = useMemo<CartState>(
    () => ({ cart, count: cart?.groups.reduce((n, g) => n + g.lines.length, 0) ?? 0, refresh, set }),
    [cart, refresh, set]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}
