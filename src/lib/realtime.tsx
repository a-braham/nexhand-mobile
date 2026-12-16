/**
 * Realtime events over WebSocket (nexhand-api realtime.rs) and the unread badges.
 *
 * - Connects while someone is logged in: `POST /v1/ws/ticket` → `ws://…/v1/ws?ticket=…`
 *   (tickets are single use, so every (re)connect gets a new one).
 * - Reconnects with exponential backoff (1 s → 30 s, jittered).
 * - Events are best effort: after every (re)connect a `resync` event tells screens to
 *   refetch over REST.
 * - Disconnects when the app goes to the background and reconnects on foreground.
 */
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { api } from './api';
import { useAuth } from './auth';
import { conversations, notificationsApi } from './chat';
import { WS_URL } from './config';
import type { RealtimeEvent } from './types';

type Listener = (event: RealtimeEvent) => void;
const listeners = new Set<Listener>();

function emit(event: RealtimeEvent) {
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch (error) {
      console.warn('[realtime] listener failed', error);
    }
  }
}

/** Subscribe a screen to realtime events (the latest `handler` is always used). */
export function useRealtimeEvent(handler: Listener) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const listener: Listener = (event) => ref.current(event);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}

type RealtimeState = {
  connected: boolean;
  unreadMessages: number;
  unreadNotifications: number;
  /** Re-read both unread counts from the API. */
  refreshCounts: () => void;
};

const RealtimeContext = createContext<RealtimeState | null>(null);

const MAX_BACKOFF_MS = 30_000;

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [connected, setConnected] = useState(false);
  const [counts, setCounts] = useState({ owner: null as string | null, messages: 0, notifications: 0 });

  const refreshCounts = useCallback(() => {
    if (!userId) return;
    Promise.all([conversations.list({ limit: 1 }), notificationsApi.list({ limit: 1 })]).then(
      ([c, n]) => setCounts({ owner: userId, messages: c.unread_total, notifications: n.unread }),
      () => undefined
    );
  }, [userId]);

  // Socket lifecycle, per logged-in user.
  useEffect(() => {
    if (!userId) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let stopped = false; // logged out / unmounted
    let paused = AppState.currentState === 'background';

    const schedule = () => {
      if (stopped || paused || timer) return;
      const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) * (0.5 + Math.random() / 2);
      attempt += 1;
      timer = setTimeout(() => {
        timer = null;
        connect();
      }, delay);
    };

    const connect = async () => {
      if (stopped || paused || socket) return;
      let ticket: string;
      try {
        ticket = (await api.post<{ ticket: string }>('/v1/ws/ticket')).ticket;
      } catch {
        schedule();
        return;
      }
      if (stopped || paused || socket) return;
      const ws = new WebSocket(`${WS_URL}/v1/ws?ticket=${encodeURIComponent(ticket)}`);
      socket = ws;
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        emit({ type: 'resync' });
      };
      ws.onmessage = (message) => {
        if (typeof message.data !== 'string') return;
        try {
          emit(JSON.parse(message.data) as RealtimeEvent);
        } catch {
          // not JSON: ignore
        }
      };
      ws.onerror = () => undefined; // onclose follows
      ws.onclose = () => {
        if (socket === ws) socket = null;
        setConnected(false);
        schedule();
      };
    };

    const close = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      const ws = socket;
      socket = null;
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
      setConnected(false);
    };

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        paused = true;
        close();
      } else if (state === 'active' && paused) {
        paused = false;
        attempt = 0;
        connect();
      }
    });

    connect();
    return () => {
      stopped = true;
      sub.remove();
      close();
    };
  }, [userId]);

  // Keep the badges current.
  useRealtimeEvent((event) => {
    if (!userId) return;
    if (event.type === 'resync') refreshCounts();
    else if (event.type === 'message.new' && event.message.sender_id !== userId) refreshCounts();
    else if (event.type === 'notification.new') {
      setCounts((c) =>
        c.owner === userId ? { ...c, notifications: c.notifications + 1 } : c
      );
    }
  });

  const mine = counts.owner === userId && userId != null;
  const value = useMemo<RealtimeState>(
    () => ({
      connected,
      unreadMessages: mine ? counts.messages : 0,
      unreadNotifications: mine ? counts.notifications : 0,
      refreshCounts,
    }),
    [connected, mine, counts, refreshCounts]
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeState {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error('useRealtime must be used inside RealtimeProvider');
  return context;
}
