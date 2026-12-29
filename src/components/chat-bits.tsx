/** Pieces of the chat thread: message bubbles, offer cards, system lines, item bar. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, type BadgeTone } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { offerHoursLeft, offerIsMine, offerIsOpen } from '@/lib/chat';
import { formatDate, formatDateTime, formatRwf, formatTime } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import type { ItemLite, Message, Offer, OfferStatus } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const OFFER_TONE: Record<OfferStatus, BadgeTone> = {
  pending: 'warning',
  accepted: 'success',
  declined: 'danger',
  withdrawn: 'neutral',
  expired: 'neutral',
  countered: 'neutral',
};

/** Pending but past the deadline while the thread was open: shown as expired. */
export function effectiveStatus(offer: Offer): OfferStatus {
  return offer.status === 'pending' && !offerIsOpen(offer) ? 'expired' : offer.status;
}

export function OfferStatusBadge({ offer }: { offer: Offer }) {
  const { t } = useI18n();
  const status = effectiveStatus(offer);
  return <Badge label={t(`offer.status.${status}`)} tone={OFFER_TONE[status]} />;
}

const SYSTEM_EVENTS: Record<string, MessageKey> = {
  'offer.accepted': 'chat.system.accepted',
  'offer.declined': 'chat.system.declined',
  'offer.withdrawn': 'chat.system.withdrawn',
};

/** System lines are localised from `event` (the `body` is English); unknown events fall back to it. */
export function systemText(t: (key: MessageKey, vars?: Record<string, string | number>) => string, message: Message) {
  const key = message.event ? SYSTEM_EVENTS[message.event] : undefined;
  if (key && message.offer) return t(key, { amount: formatRwf(message.offer.amount_rwf) });
  return message.body;
}

/** One-line preview for the inbox. */
export function previewText(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  message: Message,
  mine: boolean
) {
  if (message.kind === 'offer' && message.offer) {
    const amount = formatRwf(message.offer.amount_rwf);
    if (message.offer.parent_id) return t(mine ? 'chat.preview.myCounter' : 'chat.preview.counter', { amount });
    return t(mine ? 'chat.preview.myOffer' : 'chat.preview.offer', { amount });
  }
  if (message.kind === 'system') return systemText(t, message);
  return mine ? t('chat.preview.you', { text: message.body }) : message.body;
}

export function SystemLine({ message, role }: { message: Message; role?: 'buyer' | 'seller' }) {
  const styles = useStyles();
  const { t } = useI18n();
  const text =
    message.event === 'offer.accepted' && message.offer && role === 'buyer'
      ? t('chat.system.agreedBuyer', { amount: formatRwf(message.offer.amount_rwf) })
      : systemText(t, message);
  return (
    <View style={styles.system}>
      <Label variant="small" style={styles.systemText}>
        {text}
      </Label>
    </View>
  );
}

/** A centred grey pill: hints under the thread ("Only the latest offer is open", the protection tip). */
export function ThreadNote({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.note}>
      <Label variant="small" style={styles.systemText}>
        {children}
      </Label>
    </View>
  );
}

export function TextBubble({
  message,
  mine,
  receipt,
  onLongPress,
}: {
  message: Message;
  mine: boolean;
  receipt?: 'sent' | 'seen' | null;
  onLongPress?: () => void;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      <Pressable
        onLongPress={onLongPress}
        delayLongPress={450}
        accessibilityHint={onLongPress ? t('chat.reportHint') : undefined}
        style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        <Label style={mine ? styles.textMine : undefined}>{message.body}</Label>
        <Label style={[styles.time, mine && styles.timeMine]}>{formatTime(message.created_at)}</Label>
      </Pressable>
      {receipt ? (
        <Label variant="muted" style={styles.receipt}>
          {receipt === 'seen' ? t('chat.seen') : t('chat.sent')}
        </Label>
      ) : null}
    </View>
  );
}

export type OfferAction = 'accept' | 'decline' | 'counter' | 'withdraw';

/**
 * An offer or counter-offer card (DESIGN-BRIEF §2.1, COPY-RW §4.3). Whose turn it is comes from
 * `proposer_id`: the member who made the open offer can only withdraw it; the other party accepts, counters
 * or declines. Closed cards show what happened (countered → replaced by, expired at, declined, withdrawn).
 */
export function OfferCard({
  message,
  meId,
  otherName,
  role,
  busy,
  replacement,
  canAnswer = true,
  onAction,
}: {
  message: Message;
  meId: string;
  otherName: string;
  role: 'buyer' | 'seller';
  busy: string | null;
  /** The counter that replaced this offer, when it's `countered`. */
  replacement?: Offer | null;
  /** False when the chat is blocked or the item is no longer live. */
  canAnswer?: boolean;
  onAction: (action: OfferAction, offer: Offer) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const offer = message.offer;
  if (!offer) return <TextBubble message={message} mine={message.sender_id === meId} />;
  const mine = offerIsMine(offer, meId);
  const open = offerIsOpen(offer);
  const status = effectiveStatus(offer);
  const counter = offer.parent_id != null;
  const amount = formatRwf(offer.amount_rwf);
  const myTurn = open && !mine;

  const heading = mine
    ? counter
      ? t('offer.card.yourCounter')
      : t('offer.card.yourOffer')
    : counter
      ? t('offer.card.theirCounter', { name: otherName })
      : t('offer.card.theirOffer', { name: otherName });

  const pill = open ? (
    myTurn ? (
      <Badge label={t('offer.card.yourTurn', { hours: offerHoursLeft(offer) })} tone="warning" />
    ) : (
      <Badge label={t('offer.card.theirTurn')} tone="brand" />
    )
  ) : (
    <Badge label={t(`offer.status.${status}`)} tone={OFFER_TONE[status]} />
  );

  let detail: string | null = null;
  if (open && mine) detail = t('offer.card.sent', { name: otherName });
  else if (open && role === 'buyer') detail = t('offer.card.validBuyer', { hours: offerHoursLeft(offer), amount });
  else if (open) detail = t('offer.card.validSeller', { hours: offerHoursLeft(offer), name: otherName });
  else if (status === 'countered' && replacement) detail = t('offer.card.replaced', { amount: formatRwf(replacement.amount_rwf) });
  else if (status === 'expired') detail = t('offer.card.expiredAt', { time: formatDateTime(offer.expires_at, locale) });
  else if (status === 'declined') detail = mine ? t('offer.card.declinedBy', { name: otherName }) : t('offer.card.declinedByYou');
  else if (status === 'withdrawn') detail = mine ? t('offer.card.withdrawnByYou') : t('offer.card.withdrawnBy', { name: otherName });
  else if (status === 'accepted') detail = t('offer.agreedPrice');

  const busyFor = (action: OfferAction) => busy === `${action}-${offer.id}`;
  return (
    <View style={[styles.row, styles.offerRow, mine ? styles.rowMine : styles.rowTheirs]}>
      <View
        style={[styles.offer, myTurn && styles.offerActive]}
        accessibilityLabel={`${heading}: ${amount}`}>
        <View style={styles.offerHead}>
          <Ionicons name="pricetag-outline" size={15} color={colors.primary} />
          <Label style={styles.offerLabel} numberOfLines={2}>
            {heading}
          </Label>
          {pill}
        </View>
        <Label style={[styles.offerAmount, !open && status !== 'accepted' && styles.offerAmountClosed]}>{amount}</Label>
        {detail ? <Label variant="small">{detail}</Label> : null}
        {myTurn && canAnswer ? (
          <View style={styles.offerActions}>
            <Button
              title={t('offer.accept')}
              onPress={() => onAction('accept', offer)}
              loading={busyFor('accept')}
              style={styles.action}
            />
            <Button
              variant="outline"
              title={t('offer.counter')}
              onPress={() => onAction('counter', offer)}
              disabled={busy != null}
              style={styles.action}
            />
            <Button
              variant="outline"
              title={t('offer.decline')}
              onPress={() => onAction('decline', offer)}
              loading={busyFor('decline')}
              style={styles.action}
            />
          </View>
        ) : null}
        {open && mine ? (
          <Button
            variant="outline"
            title={t('offer.withdraw')}
            onPress={() => onAction('withdraw', offer)}
            loading={busyFor('withdraw')}
          />
        ) : null}
        <Label style={styles.time}>{formatTime(message.created_at)}</Label>
      </View>
    </View>
  );
}

/** "Aline has until Sun 17 Jan, 10:12 to answer. Only the latest offer is open." under the open offer. */
export function OpenOfferNote({ offer, meId, otherName }: { offer: Offer; meId: string; otherName: string }) {
  const { t, locale } = useI18n();
  const vars = { name: otherName, date: formatDate(offer.expires_at, locale), time: formatTime(offer.expires_at) };
  return (
    <ThreadNote>{offerIsMine(offer, meId) ? t('offer.note.theirTurn', vars) : t('offer.note.yourTurn', vars)}</ThreadNote>
  );
}

export function ItemBar({
  item,
  agreedPrice,
  action,
  onPress,
}: {
  item: ItemLite;
  agreedPrice?: number | null;
  action?: ReactNode;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const agreed = agreedPrice != null;
  return (
    <View style={[styles.itemBar, agreed && styles.itemBarAgreed]}>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.itemMain}>
        {item.photo_url ? (
          <Image source={{ uri: item.photo_url }} style={styles.itemPhoto} contentFit="cover" />
        ) : (
          <View style={[styles.itemPhoto, styles.itemPhotoEmpty]}>
            <Ionicons name="image-outline" size={20} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <Label numberOfLines={2} style={styles.bold}>
            {item.title}
          </Label>
          {agreed ? (
            <View style={styles.agreedRow}>
              <Label style={styles.agreedLine}>{formatRwf(agreedPrice)}</Label>
              <Label variant="small" style={styles.struck}>
                {formatRwf(item.price_rwf)}
              </Label>
              <Label style={styles.agreedTag}>● {t('offer.agreedShort')}</Label>
            </View>
          ) : (
            <Label variant="small">
              {item.negotiable
                ? t('chat.priceNegotiable', { amount: formatRwf(item.price_rwf) })
                : formatRwf(item.price_rwf)}
            </Label>
          )}
          {item.status !== 'active' ? (
            <Label variant="small" style={styles.notLive}>
              {t('chat.itemNotLive')}
            </Label>
          ) : null}
        </View>
      </Pressable>
      {action}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bold: { fontWeight: '700', fontSize: 15 },
  row: { marginVertical: 4, maxWidth: '82%' },
  offerRow: { maxWidth: '90%' },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { borderRadius: 20, paddingHorizontal: Spacing.md, paddingVertical: 10, gap: 2 },
  bubbleMine: { backgroundColor: c.primary, borderBottomRightRadius: 6 },
  bubbleTheirs: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderBottomLeftRadius: 6 },
  textMine: { color: c.onPrimary },
  time: { fontSize: 11, color: c.inkMuted, alignSelf: 'flex-end' },
  timeMine: { color: c.primarySoft },
  receipt: { fontSize: 12, marginTop: 2 },
  system: {
    alignSelf: 'center',
    marginVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: c.muted,
    maxWidth: '92%',
  },
  systemText: { textAlign: 'center' },
  note: { alignSelf: 'center', marginVertical: Spacing.xs, paddingHorizontal: Spacing.md, maxWidth: '92%' },
  offer: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    padding: Spacing.md,
    gap: Spacing.sm,
    minWidth: 240,
    flexShrink: 1,
  },
  offerActive: { borderColor: c.primary, borderWidth: 2 },
  offerHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  offerLabel: { flex: 1, minWidth: 90, fontSize: 13, fontWeight: '700', color: c.inkMuted },
  offerAmount: { fontSize: 24, fontWeight: '800', color: c.ink },
  offerAmountClosed: { color: c.inkMuted },
  offerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  action: { flexGrow: 1, minWidth: 84 },
  itemBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
    backgroundColor: c.surface,
  },
  itemBarAgreed: { backgroundColor: c.primarySoft },
  itemMain: { flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  itemPhoto: { width: 52, height: 52, borderRadius: Radius.md, backgroundColor: c.muted },
  itemPhotoEmpty: { alignItems: 'center', justifyContent: 'center' },
  agreedRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: Spacing.sm },
  agreedLine: { color: c.success, fontWeight: '800' },
  agreedTag: { color: c.success, fontWeight: '700', fontSize: 13 },
  struck: { textDecorationLine: 'line-through' },
  notLive: { color: c.warning },
}));
