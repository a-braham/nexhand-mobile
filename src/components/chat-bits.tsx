/** Pieces of the chat thread: message bubbles, offer cards, system lines, item bar. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { offerIsOpen } from '@/lib/chat';
import { formatDateTime, formatRwf, formatTime } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import type { ItemLite, Message, Offer, OfferStatus } from '@/lib/types';

const OFFER_TONE: Record<OfferStatus, 'neutral' | 'brand' | 'warning' | 'danger' | 'info'> = {
  pending: 'warning',
  accepted: 'brand',
  declined: 'danger',
  withdrawn: 'neutral',
  expired: 'neutral',
};

export function OfferStatusBadge({ offer }: { offer: Offer }) {
  const { t } = useI18n();
  // Pending but past the deadline while the thread was open: show it as expired.
  const status = offer.status === 'pending' && !offerIsOpen(offer) ? 'expired' : offer.status;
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
    return t(mine ? 'chat.preview.myOffer' : 'chat.preview.offer', { amount: formatRwf(message.offer.amount_rwf) });
  }
  if (message.kind === 'system') return systemText(t, message);
  return mine ? t('chat.preview.you', { text: message.body }) : message.body;
}

export function SystemLine({ message }: { message: Message }) {
  const { t } = useI18n();
  return (
    <View style={styles.system}>
      <Label variant="muted" style={styles.systemText}>
        {systemText(t, message)}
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

export function OfferCard({
  message,
  mine,
  role,
  busy,
  onAccept,
  onDecline,
  onWithdraw,
}: {
  message: Message;
  mine: boolean;
  role: 'buyer' | 'seller';
  busy: string | null;
  onAccept: (offer: Offer) => void;
  onDecline: (offer: Offer) => void;
  onWithdraw: (offer: Offer) => void;
}) {
  const { t, locale } = useI18n();
  const offer = message.offer;
  if (!offer) return <TextBubble message={message} mine={mine} />;
  const open = offerIsOpen(offer);
  const status = open || offer.status !== 'pending' ? offer.status : 'expired';
  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      <View style={styles.offer} accessibilityLabel={t('chat.offerCard', { amount: formatRwf(offer.amount_rwf) })}>
        <View style={styles.offerHead}>
          <Ionicons name="pricetag-outline" size={16} color={Colors.brandDark} />
          <Label variant="label">{mine ? t('chat.yourOffer') : t('chat.theirOffer')}</Label>
        </View>
        <Label style={styles.offerAmount}>{formatRwf(offer.amount_rwf)}</Label>
        <View style={styles.offerStatus}>
          <OfferStatusBadge offer={offer} />
          {status === 'accepted' ? <Label style={styles.agreed}>{t('offer.agreedPrice')}</Label> : null}
        </View>
        {open ? (
          <Label variant="muted" style={styles.small}>
            {t('offer.expires', { time: formatDateTime(offer.expires_at, locale) })}
          </Label>
        ) : null}
        {open && role === 'seller' ? (
          <View style={styles.offerActions}>
            <View style={styles.fill}>
              <Button title={t('offer.accept')} onPress={() => onAccept(offer)} loading={busy === `accept-${offer.id}`} />
            </View>
            <View style={styles.fill}>
              <Button
                variant="secondary"
                title={t('offer.decline')}
                onPress={() => onDecline(offer)}
                loading={busy === `decline-${offer.id}`}
              />
            </View>
          </View>
        ) : null}
        {open && role === 'buyer' ? (
          <Button
            variant="secondary"
            title={t('offer.withdraw')}
            onPress={() => onWithdraw(offer)}
            loading={busy === `withdraw-${offer.id}`}
          />
        ) : null}
        <Label style={styles.time}>{formatTime(message.created_at)}</Label>
      </View>
    </View>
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
  const { t } = useI18n();
  return (
    <View style={styles.itemBar}>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.itemMain}>
        {item.photo_url ? (
          <Image source={{ uri: item.photo_url }} style={styles.itemPhoto} contentFit="cover" />
        ) : (
          <View style={[styles.itemPhoto, styles.itemPhotoEmpty]}>
            <Ionicons name="image-outline" size={20} color={Colors.textSecondary} />
          </View>
        )}
        <View style={styles.fill}>
          <Label numberOfLines={1} style={styles.bold}>
            {item.title}
          </Label>
          {agreedPrice != null ? (
            <Label style={styles.agreedLine}>
              {t('offer.agreedPriceValue', { amount: formatRwf(agreedPrice) })}{' '}
              <Label variant="muted" style={styles.struck}>
                {formatRwf(item.price_rwf)}
              </Label>
            </Label>
          ) : (
            <Label variant="muted">{formatRwf(item.price_rwf)}</Label>
          )}
          {item.status !== 'active' ? (
            <Label variant="muted" style={styles.small}>
              {t('chat.itemNotLive')}
            </Label>
          ) : null}
        </View>
      </Pressable>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  row: { marginVertical: 3, maxWidth: '82%' },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, gap: 2 },
  bubbleMine: { backgroundColor: Colors.brand },
  bubbleTheirs: { backgroundColor: Colors.surface },
  textMine: { color: Colors.white },
  time: { fontSize: 11, color: Colors.textSecondary, alignSelf: 'flex-end' },
  timeMine: { color: Colors.brandSoft },
  receipt: { fontSize: 12, marginTop: 2 },
  system: { alignSelf: 'center', marginVertical: Spacing.sm, paddingHorizontal: Spacing.md },
  systemText: { fontSize: 13, textAlign: 'center' },
  offer: {
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.brand,
    backgroundColor: Colors.background,
    padding: Spacing.md,
    gap: Spacing.xs,
    minWidth: 230,
  },
  offerHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  offerAmount: { fontSize: 22, fontWeight: '700', color: Colors.text },
  offerStatus: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  agreed: { color: Colors.brandDark, fontWeight: '600' },
  offerActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  itemBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.background,
  },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  itemPhoto: { width: 48, height: 48, borderRadius: Radius.sm, backgroundColor: Colors.surface },
  itemPhotoEmpty: { alignItems: 'center', justifyContent: 'center' },
  agreedLine: { color: Colors.brandDark, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through', fontSize: 13 },
});
