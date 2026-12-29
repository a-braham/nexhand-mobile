import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { Avatar, ErrorView, ListRow, LoadingView, Notice } from '@/components/common';
import { EvidencePhotos } from '@/components/evidence-photos';
import { decisionText } from '@/components/order-bits';
import { Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useUser } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { disputesApi, ordersApi } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Dispute, Order } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const MAX_BODY = 2000;

/** A dispute: what was reported, the thread with the other party and the arbiter, the decision. */
export default function DisputeScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUser();
  const { t, locale } = useI18n();
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showPhotos, setShowPhotos] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await disputesApi.get(id);
      setDispute(next);
      setError(null);
      ordersApi.get(next.order_id).then(setOrder, () => undefined);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((event) => {
    if (event.type === 'resync') load();
    else if (event.type === 'notification.new' && event.notification.payload.dispute_id === id) load();
    else if (event.type === 'order.updated' && event.order_id === dispute?.order_id) load();
  });

  if (!dispute) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const send = async () => {
    const text = body.trim();
    if (!text || sending || uploading) return;
    setSending(true);
    setSendError(null);
    try {
      setDispute(await disputesApi.reply(dispute.id, text, photos));
      setBody('');
      setPhotos([]);
      setResetKey((k) => k + 1);
      setShowPhotos(false);
    } catch (e) {
      setSendError(errorMessage(t, e));
      load();
    } finally {
      setSending(false);
    }
  };

  const title = order?.items[0]?.title;
  const messages = [...dispute.messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const openedByMe = dispute.opened_by === me.id;
  const openerRole = order ? (order.buyer.id === dispute.opened_by ? 'buyer' : 'seller') : null;
  const openerName = openedByMe ? t('dispute.you') : openerRole ? (order?.[openerRole].name ?? '') : '';
  const roleLabel = (role: string) =>
    role === 'buyer'
      ? t('dispute.roleShort.buyer')
      : role === 'seller'
        ? t('dispute.roleShort.seller')
        : t('dispute.roleShort.arbiter');

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen options={{ title: title ?? t('dispute.title') }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.banner}>
          <Ionicons
            name={dispute.status === 'open' ? 'lock-closed-outline' : 'checkmark-done-outline'}
            size={18}
            color={colors.warning}
          />
          <Label style={styles.bannerText}>
            {dispute.status === 'open'
              ? t(openedByMe ? 'dispute.bannerMine' : 'dispute.bannerTheirs', {
                  reason: t(`disputeReason.${dispute.reason}`),
                })
              : t('dispute.statusResolved')}
          </Label>
        </View>
        {order ? (
          <ListRow
            icon="receipt-outline"
            title={title ?? t('orders.view')}
            subtitle={`${t('dispute.orderLink')} · ${formatDateTime(dispute.created_at, locale)}`}
            onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
          />
        ) : null}

        {dispute.status === 'resolved' && dispute.decision ? (
          <Notice tone="success">
            <Label variant="subtitle">{t('dispute.decided')}</Label>
            <Label style={styles.bold}>{decisionText(t, dispute.decision, dispute.seller_bps)}</Label>
            {dispute.note ? <Label>{t('dispute.note', { note: dispute.note })}</Label> : null}
            {dispute.resolved_at ? <Label variant="muted">{formatDateTime(dispute.resolved_at, locale)}</Label> : null}
          </Notice>
        ) : (
          <Label variant="small">{t('dispute.waiting')}</Label>
        )}

        {/* The opening report is the first message of the thread. */}
        <ThreadMessage
          name={openerName}
          role={openerRole ? roleLabel(openerRole) : null}
          body={dispute.details}
          photos={dispute.photos}
          time={formatDateTime(dispute.created_at, locale)}
          tone="party"
        />
        {messages.map((m) => {
          const mine = m.author_id === me.id;
          return (
            <ThreadMessage
              key={m.id}
              name={mine ? t('dispute.you') : m.author_name || roleLabel(m.author_role)}
              role={roleLabel(m.author_role === 'buyer' || m.author_role === 'seller' ? m.author_role : 'arbiter')}
              body={m.body}
              photos={m.photos}
              time={formatDateTime(m.created_at, locale)}
              tone={m.author_role === 'arbiter' ? 'arbiter' : 'party'}
            />
          );
        })}
      </ScrollView>

      {dispute.status === 'open' ? (
        <View style={styles.composer}>
          {sendError ? <Label variant="error">{sendError}</Label> : null}
          {showPhotos ? (
            <EvidencePhotos
              key={resetKey}
              onChange={(urls, busy) => {
                setPhotos(urls);
                setUploading(busy);
              }}
            />
          ) : null}
          <View style={styles.composerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('dispute.photos')}
              accessibilityState={{ expanded: showPhotos }}
              onPress={() => setShowPhotos((v) => !v)}
              style={styles.roundMuted}>
              <Ionicons name="camera-outline" size={22} color={colors.ink} />
              {photos.length ? <View style={styles.dot} /> : null}
            </Pressable>
            <Input
              value={body}
              onChangeText={setBody}
              placeholder={t('dispute.writeArbiter')}
              accessibilityLabel={t('dispute.replyPlaceholder')}
              multiline
              maxLength={MAX_BODY}
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('dispute.send')}
              disabled={!body.trim() || uploading || sending}
              onPress={send}
              style={[styles.send, (!body.trim() || uploading || sending) && styles.sendOff]}>
              {sending ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Ionicons name="paper-plane-outline" size={20} color={colors.onPrimary} />
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function ThreadMessage({
  name,
  role,
  body,
  photos,
  time,
  tone,
}: {
  name: string;
  role: string | null;
  body: string;
  photos: string[];
  time: string;
  tone: 'party' | 'arbiter';
}) {
  const styles = useStyles();
  return (
    <View style={styles.messageRow}>
      <Avatar name={name} size={36} />
      <View style={[styles.message, tone === 'arbiter' && styles.arbiter]}>
        <View style={styles.messageHead}>
          <Label style={styles.bold}>{name}</Label>
          {role ? <Label variant="small">{role}</Label> : null}
        </View>
        <Label style={styles.messageBody}>{body}</Label>
        <PhotoRow photos={photos} />
        <Label variant="small" style={styles.time}>
          {time}
        </Label>
      </View>
    </View>
  );
}

function PhotoRow({ photos }: { photos: string[] }) {
  const styles = useStyles();
  if (!photos.length) return null;
  return (
    <View style={styles.photos}>
      {photos.map((url) => (
        <Image key={url} source={{ uri: url }} style={styles.photo} contentFit="cover" />
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  bold: { fontWeight: '700' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: c.warningSoft,
  },
  bannerText: { flex: 1, color: c.warning, fontWeight: '700', fontSize: 14 },
  messageRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  message: {
    flex: 1,
    gap: Spacing.xs,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  arbiter: { backgroundColor: c.warningSoft, borderColor: c.warningSoft },
  messageHead: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm, flexWrap: 'wrap' },
  messageBody: { lineHeight: 22 },
  time: { fontSize: 12 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  photo: { width: 104, height: 76, borderRadius: Radius.md, backgroundColor: c.border },
  composer: {
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
  roundMuted: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { position: 'absolute', top: 8, right: 8, width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderRadius: 24,
    backgroundColor: c.muted,
    borderWidth: 0,
    paddingTop: 12,
  },
  send: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOff: { opacity: 0.5 },
}));
