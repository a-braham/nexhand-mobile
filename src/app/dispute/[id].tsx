import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, ErrorView, ListRow, LoadingView, Notice } from '@/components/common';
import { EvidencePhotos } from '@/components/evidence-photos';
import { decisionText } from '@/components/order-bits';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useUser } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { disputesApi, ordersApi } from '@/lib/orders';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Dispute, Order } from '@/lib/types';
import { makeStyles } from '@/lib/theme';

const MAX_BODY = 2000;

/** A dispute: what was reported, the thread with the other party and the arbiter, the decision. */
export default function DisputeScreen() {
  const styles = useStyles();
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

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen options={{ title: t('dispute.title') }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Badge
            label={t(dispute.status === 'open' ? 'dispute.statusOpen' : 'dispute.statusResolved')}
            tone={dispute.status === 'open' ? 'danger' : 'neutral'}
          />
          <Label variant="muted">{formatDateTime(dispute.created_at, locale)}</Label>
        </View>
        {order ? (
          <ListRow
            icon="receipt-outline"
            title={title ?? t('orders.view')}
            subtitle={t('dispute.orderLink')}
            onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
          />
        ) : null}

        {dispute.status === 'resolved' && dispute.decision ? (
          <Notice tone="success">
            <Label variant="subtitle">{t('dispute.decided')}</Label>
            <Label style={styles.bold}>{decisionText(t, dispute.decision, dispute.seller_bps)}</Label>
            {dispute.note ? <Label>{t('dispute.note', { note: dispute.note })}</Label> : null}
            {dispute.resolved_at ? (
              <Label variant="muted">{formatDateTime(dispute.resolved_at, locale)}</Label>
            ) : null}
          </Notice>
        ) : (
          <Notice tone="info">
            <Label>{t('dispute.waiting')}</Label>
          </Notice>
        )}

        <View style={styles.opening}>
          <Label variant="label">
            {t(openedByMe ? 'dispute.youReported' : 'dispute.theyReported', {
              reason: t(`disputeReason.${dispute.reason}`),
            })}
          </Label>
          <Label>{dispute.details}</Label>
          <PhotoRow photos={dispute.photos} />
        </View>

        <Label variant="label">{t('dispute.messages')}</Label>
        {messages.length === 0 ? <Label variant="muted">{t('dispute.noMessages')}</Label> : null}
        {messages.map((m) => {
          const mine = m.author_id === me.id;
          return (
            <View
              key={m.id}
              style={[styles.message, mine ? styles.mine : m.author_role === 'arbiter' ? styles.arbiter : styles.theirs]}>
              <Label variant="muted" style={styles.small}>
                {mine ? t('dispute.you') : t(`dispute.role.${m.author_role}`, { name: m.author_name || '' })} ·{' '}
                {formatDateTime(m.created_at, locale)}
              </Label>
              <Label>{m.body}</Label>
              <PhotoRow photos={m.photos} />
            </View>
          );
        })}

        {dispute.status === 'open' ? (
          <View style={styles.composer}>
            {sendError ? <Label variant="error">{sendError}</Label> : null}
            <Input
              value={body}
              onChangeText={setBody}
              placeholder={t('dispute.replyPlaceholder')}
              accessibilityLabel={t('dispute.replyPlaceholder')}
              multiline
              maxLength={MAX_BODY}
              style={styles.input}
            />
            <EvidencePhotos
              key={resetKey}
              onChange={(urls, busy) => {
                setPhotos(urls);
                setUploading(busy);
              }}
            />
            <Button
              title={t('dispute.send')}
              onPress={send}
              loading={sending}
              disabled={!body.trim() || uploading}
            />
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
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
  fill: { flex: 1, backgroundColor: c.surface },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bold: { fontWeight: '600' },
  small: { fontSize: 12 },
  opening: { gap: Spacing.xs, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: c.muted },
  message: { gap: Spacing.xs, padding: Spacing.sm, borderRadius: Radius.md, maxWidth: '92%' },
  mine: { alignSelf: 'flex-end', backgroundColor: c.primarySoft },
  theirs: { alignSelf: 'flex-start', backgroundColor: c.muted },
  arbiter: { alignSelf: 'stretch', maxWidth: '100%', backgroundColor: c.infoSoft },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  photo: { width: 72, height: 72, borderRadius: Radius.sm, backgroundColor: c.border },
  composer: { gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingTop: Spacing.md },
  input: { minHeight: 80, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
