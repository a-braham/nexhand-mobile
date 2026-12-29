import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ItemBar, OfferCard, SystemLine, TextBubble } from '@/components/chat-bits';
import { ErrorView, IconButton, LoadingView, Notice } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { conversations, offerIsOpen, offers } from '@/lib/chat';
import { notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { cartApi } from '@/lib/orders';
import { useRealtime, useRealtimeEvent } from '@/lib/realtime';
import type { Conversation, Message, Offer } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const PAGE = 30;
/** Fallback refresh while the realtime socket is down. */
const POLL_MS = 10_000;
const MAX_LENGTH = 2000;

/** Messages ids are UUIDv7 (time-ordered): keep them unique, newest first. */
function merge(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/**
 * A conversation about an item (nexhand-api chat.rs): messages newest first in an
 * inverted list (scroll up for older ones), offers with accept / decline / withdraw,
 * read receipts, realtime updates, report a message (long press), blocked state.
 */
export default function ChatScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUser();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { connected, refreshCounts } = useRealtime();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const cart = useCart();
  const focused = useRef(false);

  const markRead = useCallback(() => {
    conversations.markRead(id).then(refreshCounts, () => undefined);
  }, [id, refreshCounts]);

  /** Conversation + newest page, merged into what we have (keeps older pages). */
  const load = useCallback(
    async (initial = false) => {
      try {
        const [conv, page] = await Promise.all([conversations.get(id), conversations.messages(id, { limit: PAGE })]);
        setConversation(conv);
        setMessages((current) => (initial ? page.data : merge(current, page.data)));
        if (initial) setCursor(page.next_cursor ?? null);
        setError(null);
        if (focused.current) markRead();
      } catch (e) {
        setError(errorMessage(t, e));
      }
    },
    [id, t, markRead]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([conversations.get(id), conversations.messages(id, { limit: PAGE })]).then(
      ([conv, page]) => {
        if (cancelled) return;
        setConversation(conv);
        setMessages(page.data);
        setCursor(page.next_cursor ?? null);
        setError(null);
      },
      (e: unknown) => {
        if (!cancelled) setError(errorMessage(t, e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  // Coming back (e.g. from the profile after blocking): refetch; the first focus is the initial load.
  const seenFocus = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (seenFocus.current) load();
      else markRead();
      seenFocus.current = true;
      return () => {
        focused.current = false;
      };
    }, [markRead, load])
  );

  // Fallback polling only while the socket is down.
  useEffect(() => {
    if (connected) return;
    const timer = setInterval(() => {
      if (focused.current) load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [connected, load]);

  const applyOffer = (offer: Offer) => {
    setMessages((current) => current.map((m) => (m.offer?.id === offer.id ? { ...m, offer } : m)));
    setConversation((c) =>
      c
        ? {
            ...c,
            pending_offer:
              offer.status === 'pending' ? offer : c.pending_offer?.id === offer.id ? null : c.pending_offer,
            accepted_offer: offer.status === 'accepted' ? offer : c.accepted_offer,
          }
        : c
    );
  };

  useRealtimeEvent((event) => {
    switch (event.type) {
      case 'message.new':
        if (event.conversation_id !== id) return;
        setMessages((current) => merge(current, [event.message]));
        if (event.message.kind !== 'text') {
          // Offers and system lines change the pending offer.
          conversations.get(id).then(setConversation, () => undefined);
        }
        if (event.message.sender_id !== me.id && focused.current) markRead();
        return;
      case 'conversation.read':
        if (event.conversation_id !== id || event.reader_id === me.id) return;
        setConversation((c) => (c ? { ...c, other_last_read_at: event.read_at } : c));
        return;
      case 'offer.updated':
        if (event.offer.conversation_id !== id) return;
        applyOffer(event.offer);
        return;
      case 'block.changed': {
        const other = conversation?.other.id;
        const involves =
          (event.blocker_id === me.id && event.blocked_id === other) ||
          (event.blocker_id === other && event.blocked_id === me.id);
        if (!involves) return;
        // Blocked: disable at once. Unblocked: the other side may still block, so ask the API.
        if (event.blocked) setConversation((c) => (c ? { ...c, blocked: true } : c));
        else conversations.get(id).then(setConversation, () => undefined);
        return;
      }
      case 'resync':
        load();
        return;
    }
  });

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await conversations.messages(id, { cursor, limit: PAGE });
      setMessages((current) => merge(current, page.data));
      setCursor(page.next_cursor ?? null);
    } catch {
      // try again on the next scroll
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const message = await conversations.send(id, body);
      setMessages((current) => merge(current, [message]));
      setDraft('');
    } catch (e) {
      if (isApiError(e, 'blocked')) setConversation((c) => (c ? { ...c, blocked: true } : c));
      setSendError(errorMessage(t, e));
    } finally {
      setSending(false);
    }
  };

  const decide = async (action: 'accept' | 'decline' | 'withdraw', offer: Offer) => {
    setBusy(`${action}-${offer.id}`);
    try {
      applyOffer(await offers[action](offer.id));
    } catch (e) {
      notify(t('common.error'), errorMessage(t, e));
      load();
    } finally {
      setBusy(null);
    }
  };

  const report = (message: Message) =>
    router.push({ pathname: '/report', params: { targetType: 'message', targetId: message.id } });


  // Read receipt on my most recent message only.
  const lastMine = messages.find((m) => m.sender_id === me.id && m.kind === 'text');

  if (!conversation) return error ? <ErrorView message={error} onRetry={() => load(true)} /> : <LoadingView />;

  // The latest accepted offer is the agreed price (used at checkout in M2).
  const agreedPrice = conversation.accepted_offer?.amount_rwf ?? null;
  const other = conversation.other;
  const otherName = other.name || t('chat.someone');
  const canOffer =
    conversation.role === 'buyer' &&
    conversation.item.negotiable &&
    conversation.item.status === 'active' &&
    !conversation.blocked &&
    agreedPrice == null &&
    !(conversation.pending_offer && offerIsOpen(conversation.pending_offer));

  // Agreed price → Buyer Protection checkout (the API already put it in the cart; adding again is harmless).
  const canBuy =
    conversation.role === 'buyer' && agreedPrice != null && conversation.item.status === 'active' && !conversation.blocked;
  const buyNow = async () => {
    setBusy('buy');
    try {
      cart.set(await cartApi.add(conversation.item.id));
      router.push('/cart');
    } catch (e) {
      notify(t('common.error'), errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  };

  const renderItem = ({ item: message }: { item: Message }) => {
    const mine = message.sender_id === me.id;
    if (message.kind === 'system') return <SystemLine message={message} />;
    if (message.kind === 'offer') {
      return (
        <OfferCard
          message={message}
          mine={mine}
          role={conversation.role}
          busy={busy}
          onAccept={(o) => decide('accept', o)}
          onDecline={(o) => decide('decline', o)}
          onWithdraw={(o) => decide('withdraw', o)}
        />
      );
    }
    const receipt =
      message.id === lastMine?.id
        ? new Date(conversation.other_last_read_at) >= new Date(message.created_at)
          ? 'seen'
          : 'sent'
        : null;
    return (
      <TextBubble
        message={message}
        mine={mine}
        receipt={receipt}
        onLongPress={mine ? undefined : () => report(message)}
      />
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          title: otherName,
          headerRight: () => (
            <IconButton
              icon="person-circle-outline"
              label={t('chat.viewProfile', { name: otherName })}
              onPress={() => router.push({ pathname: '/seller/[id]', params: { id: other.id, name: other.name ?? '' } })}
            />
          ),
        }}
      />
      <ItemBar
        item={conversation.item}
        agreedPrice={agreedPrice}
        onPress={() => router.push({ pathname: '/item/[id]', params: { id: conversation.item.id } })}
        action={
          canOffer ? (
            <Button
              variant="secondary"
              title={t('item.makeOffer')}
              onPress={() =>
                router.push({
                  pathname: '/offer',
                  params: {
                    itemId: conversation.item.id,
                    price: String(conversation.item.price_rwf),
                    title: conversation.item.title,
                    from: 'chat',
                  },
                })
              }
            />
          ) : canBuy ? (
            <Button title={t('chat.buyNow')} onPress={buyNow} loading={busy === 'buy'} />
          ) : undefined
        }
      />
      <FlatList
        inverted
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        onEndReached={loadOlder}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          loadingOlder ? (
            <Label variant="muted" style={styles.center}>
              {t('chat.loadingOlder')}
            </Label>
          ) : !cursor && messages.length > 0 ? (
            <Label variant="muted" style={styles.center}>
              {t('chat.start', { name: otherName })}
            </Label>
          ) : undefined
        }
        ListEmptyComponent={
          <Label variant="muted" style={[styles.center, styles.flipped]}>
            {t('chat.empty', { name: otherName })}
          </Label>
        }
        keyboardShouldPersistTaps="handled"
      />
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
        {conversation.blocked ? (
          <Notice tone="warning">
            <Label>{t('chat.blocked')}</Label>
          </Notice>
        ) : (
          <>
            {sendError ? <Label variant="error">{sendError}</Label> : null}
            <View style={styles.composerRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={t('chat.placeholder')}
                placeholderTextColor={colors.inkMuted}
                multiline
                maxLength={MAX_LENGTH}
                style={styles.input}
                accessibilityLabel={t('chat.placeholder')}
                onKeyPress={(e) => {
                  // Web: Enter sends, Shift+Enter adds a line.
                  const native = e.nativeEvent as { key: string; shiftKey?: boolean };
                  if (Platform.OS === 'web' && native.key === 'Enter' && !native.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <IconButton
                icon="send"
                color={draft.trim() ? colors.primary : colors.inkMuted}
                label={t('chat.send')}
                onPress={send}
                disabled={!draft.trim() || sending}
              />
            </View>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.surface },
  list: { padding: Spacing.md, flexGrow: 1 },
  center: { textAlign: 'center', marginVertical: Spacing.md },
  // The empty component is rendered inside the inverted list.
  flipped: { transform: [{ scaleY: -1 }] },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    gap: Spacing.xs,
    backgroundColor: c.surface,
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
    paddingHorizontal: Spacing.md,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 16,
    color: c.ink,
  },
}));
