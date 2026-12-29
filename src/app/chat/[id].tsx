import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ItemBar,
  OfferCard,
  type OfferAction,
  OpenOfferNote,
  SystemLine,
  TextBubble,
  ThreadNote,
} from '@/components/chat-bits';
import { ErrorView, IconButton, LoadingView, Notice } from '@/components/common';
import { SellerRow } from '@/components/reputation';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { conversations, offerIsOpen, offers, users } from '@/lib/chat';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { cartApi } from '@/lib/orders';
import { useRealtime, useRealtimeEvent } from '@/lib/realtime';
import { formatRwf } from '@/lib/format';
import type { Conversation, Message, Offer, PublicUser } from '@/lib/types';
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

  /** An offer changed (accepted, declined, withdrawn, expired, or `countered` by a newer offer). */
  const applyOffer = (offer: Offer) => {
    setMessages((current) => current.map((m) => (m.offer?.id === offer.id ? { ...m, offer } : m)));
    // A counter replaces the open offer: the new one arrives as a message (realtime or reload).
    if (offer.status === 'countered') conversations.get(id).then(setConversation, () => undefined);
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

  const openOfferSheet = (counter?: Offer) => {
    if (!conversation) return;
    router.push({
      pathname: '/offer',
      params: {
        itemId: conversation.item.id,
        price: String(conversation.item.price_rwf),
        title: conversation.item.title,
        name: conversation.other.name ?? '',
        from: 'chat',
        ...(counter ? { counterId: counter.id, current: String(counter.amount_rwf) } : {}),
      },
    });
  };

  const decide = async (action: OfferAction, offer: Offer) => {
    if (!conversation) return;
    if (action === 'counter') {
      openOfferSheet(offer);
      return;
    }
    if (action === 'accept') {
      const name = conversation.other.name || t('chat.someone');
      const ok = await confirm(
        t('offer.confirmAccept', { amount: formatRwf(offer.amount_rwf) }),
        conversation.role === 'buyer' ? t('offer.confirmAcceptBuyer') : t('offer.confirmAcceptSeller', { name }),
        { ok: t('offer.accept'), cancel: t('common.cancel') }
      );
      if (!ok) return;
    }
    setBusy(`${action}-${offer.id}`);
    try {
      const updated = await offers[action](offer.id);
      applyOffer(updated);
      // Accepting as the buyer puts the item in the cart at the agreed price (API-M6.md §1).
      if (action === 'accept' && conversation.role === 'buyer') cart.refresh();
    } catch (e) {
      // not_your_turn / offer_not_pending: someone answered first or it expired; show why and reload.
      notify(t('common.error'), errorMessage(t, e));
      load();
    } finally {
      setBusy(null);
    }
  };

  const report = (message: Message) =>
    router.push({ pathname: '/report', params: { targetType: 'message', targetId: message.id } });


  // The other party's reputation for the header (compact, DESIGN-BRIEF §2.2).
  const otherId = conversation?.other.id;
  const [profile, setProfile] = useState<PublicUser | null>(null);
  useEffect(() => {
    if (!otherId) return;
    let cancelled = false;
    users.get(otherId).then(
      (p) => {
        if (!cancelled) setProfile(p);
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [otherId]);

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

  const offersById = new Map(messages.filter((m) => m.offer).map((m) => [m.offer!.id, m.offer!]));
  const hasOffers = offersById.size > 0;
  const renderItem = ({ item: message }: { item: Message }) => {
    const mine = message.sender_id === me.id;
    if (message.kind === 'system') return <SystemLine message={message} role={conversation.role} />;
    if (message.kind === 'offer') {
      const offer = message.offer;
      const replacement = offer?.replaced_by ? offersById.get(offer.replaced_by) : null;
      const card = (
        <OfferCard
          message={message}
          meId={me.id}
          otherName={otherName}
          role={conversation.role}
          busy={busy}
          replacement={replacement}
          canAnswer={!conversation.blocked && conversation.item.status === 'active'}
          onAction={decide}
        />
      );
      // Under the open offer: who has until when (inverted list: the note renders below the card).
      if (offer && offerIsOpen(offer) && offer.id === conversation.pending_offer?.id) {
        return (
          <View>
            {card}
            <OpenOfferNote offer={offer} meId={me.id} otherName={otherName} />
          </View>
        );
      }
      return card;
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
          headerStyle: { backgroundColor: colors.surface },
          headerTitleAlign: 'left',
          headerTitle: () => (
            <View style={styles.headerTitle} accessibilityHint={t('chat.viewProfile', { name: otherName })}>
              <SellerRow
                compact
                showFollowers={false}
                seller={{
                  id: other.id,
                  name: other.name,
                  avatar_url: other.avatar_url,
                  verified: profile?.verified,
                  reputation: profile?.reputation,
                }}
                onPress={() =>
                  router.push({ pathname: '/seller/[id]', params: { id: other.id, name: other.name ?? '' } })
                }
              />
            </View>
          ),
        }}
      />
      <ItemBar
        item={conversation.item}
        agreedPrice={agreedPrice}
        onPress={() => router.push({ pathname: '/item/[id]', params: { id: conversation.item.id } })}
        action={
          canBuy ? (
            <Button
              title={t('chat.buyNowShort')}
              accessibilityLabel={t('chat.buyNow')}
              onPress={buyNow}
              loading={busy === 'buy'}
            />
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
        ListHeaderComponent={
          hasOffers && conversation.role === 'buyer' && agreedPrice == null ? <ThreadNote>{t('chat.tip')}</ThreadNote> : undefined
        }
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
              {canOffer ? (
                <IconButton
                  icon="pricetag-outline"
                  color={colors.primary}
                  label={t('item.makeOffer')}
                  onPress={() => openOfferSheet()}
                />
              ) : null}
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.send')}
                onPress={send}
                disabled={!draft.trim() || sending}
                style={({ pressed }) => [styles.sendButton, (!draft.trim() || pressed) && styles.sendIdle]}>
                <Ionicons name="send" size={20} color={colors.onPrimary} />
              </Pressable>
            </View>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  list: { padding: Spacing.md, flexGrow: 1 },
  headerTitle: { flex: 1, maxWidth: 300 },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendIdle: { opacity: 0.5 },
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
    borderRadius: 22,
    backgroundColor: c.muted,
    paddingHorizontal: Spacing.md,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 16,
    color: c.ink,
  },
}));
