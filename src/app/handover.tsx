import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Linking from 'expo-linking';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Notice } from '@/components/common';
import { HeaderTitle } from '@/components/order-bits';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { usePricing } from '@/lib/catalog';
import { useNow } from '@/lib/clock';
import { errorMessage } from '@/lib/errors';
import { formatRwf, formatTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { ordersApi, parsePickupQr } from '@/lib/orders';
import type { Order } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const LENGTH = 6;

/**
 * Seller at handover (`POST /v1/orders/{id}/handover`), two ways:
 *
 * - **Code** (frames `Order · Seller enters code / wrong code / locked`): one labelled number input (system
 *   keypad, paste and SMS autofill work) drawn as six boxes.
 * - **Scan** (frame `Order · Seller scans QR`, `?mode=scan`): the camera reads the buyer's `pickup_qr`
 *   (`nexhand://pickup/<order_id>/<token>`, API-M6.md §7.3) and sends it as `{ qr }`. Text that isn't a pickup
 *   QR, or a QR for another order, is caught here without calling the API (no try used). No camera, or
 *   permission refused: say so and fall back to the code.
 *
 * Both share one lock (`pickup_code.max_attempts` wrong tries, then `lock_minutes`, from `/v1/pricing`): wrong
 * tries say how many are left; too many lock the handover until `locked_until`.
 */
export default function HandoverScreen() {
  const styles = useStyles();
  const colors = useColors();
  const params = useLocalSearchParams<{ orderId: string; mode?: string }>();
  const orderId = params.orderId;
  const { t } = useI18n();
  const pickupRules = usePricing().data?.pickup_code;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [mode, setMode] = useState<'code' | 'scan'>(params.mode === 'scan' ? 'scan' : 'code');
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraRefused, setCameraRefused] = useState(false);
  const [scanning, setScanning] = useState(true);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const now = useNow(!!lockedUntil, 5_000);

  useEffect(() => {
    let cancelled = false;
    ordersApi.get(orderId).then(
      (next) => {
        if (cancelled) return;
        setOrder(next);
        if (next.handover_locked_until && new Date(next.handover_locked_until).getTime() > Date.now()) {
          setLockedUntil(next.handover_locked_until);
        }
      },
      () => undefined // The code can still be entered; the header just lacks the item and amount.
    );
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const locked = !!lockedUntil && new Date(lockedUntil).getTime() > now;
  const buyerName = order?.buyer.name || t('chat.someone');

  const lockFor = pickupRules ? t('time.minutes', { count: pickupRules.lock_minutes }) : null;

  /** Sends the code or the scanned QR; both answer with the same errors on the same counter. */
  const send = async (body: { code: string } | { qr: string }) => {
    setBusy(true);
    setError(null);
    try {
      await ordersApi.handover(orderId, body);
      setDone(true);
    } catch (e) {
      setCode('');
      const qr = 'qr' in body;
      if (isApiError(e, 'wrong_code') && e.triesLeft != null && e.triesLeft > 0) {
        const count = e.triesLeft;
        setError(
          lockFor
            ? t(qr ? 'handover.wrongQrLock' : 'handover.wrongCodeLock', { count, lock: lockFor })
            : t(qr ? 'handover.wrongQr' : 'handover.wrongCode', { count })
        );
      } else if (isApiError(e, 'wrong_code') || isApiError(e, 'code_locked')) {
        // tries_left 0 (just locked) or already locked: say until when. The order has it if the error doesn't.
        const until =
          e.lockedUntil ??
          (await ordersApi.get(orderId).then((o) => o.handover_locked_until ?? undefined, () => undefined));
        setLockedUntil(until ?? new Date(Date.now() + 60_000).toISOString());
        setError(null);
      } else {
        setError(errorMessage(t, e));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    if (code.length !== LENGTH || locked) return;
    send({ code });
  };

  /** One read at a time: scanning pauses until the result is in, and stays paused after an error until "Scan again". */
  const onScanned = ({ data }: BarcodeScanningResult) => {
    if (!scanning || busy || locked) return;
    setScanning(false);
    const parsed = parsePickupQr(data);
    if (!parsed) {
      setError(t('handover.notPickupQr', { name: buyerName }));
      return;
    }
    if (parsed.orderId !== orderId.toLowerCase()) {
      setError(t('handover.otherOrderQr', { name: buyerName }));
      return;
    }
    send({ qr: data.trim() });
  };

  const scanAgain = () => {
    setError(null);
    setScanning(true);
  };

  const showCode = () => {
    setError(null);
    setMode('code');
  };

  const showScan = () => {
    setError(null);
    setScanning(true);
    setMode('scan');
  };

  const askCamera = async () => {
    const next = await requestPermission();
    if (!next.granted) {
      // Refused: explain on the code screen, which works without the camera.
      setCameraRefused(true);
      setMode('code');
    }
  };

  const header = (
    <Stack.Screen
      options={{
        headerTitle: () =>
          mode === 'scan' && !done ? (
            <HeaderTitle
              title={order ? t('handover.scanTitle', { name: buyerName }) : t('handover.scanTitleNoName')}
              subtitle={order?.items[0]?.title}
            />
          ) : (
            <HeaderTitle
              title={order?.items[0]?.title ?? t('handover.title')}
              subtitle={order ? t('handover.sellingTo', { name: buyerName }) : undefined}
            />
          ),
      }}
    />
  );

  const lockedRow =
    locked && lockedUntil ? (
      <View style={styles.lockedRow}>
        <Ionicons name="lock-closed-outline" size={18} color={colors.warning} />
        <Label style={styles.lockedText}>{t('handover.lockedShort', { time: formatTime(lockedUntil), name: buyerName })}</Label>
      </View>
    ) : null;

  if (done) {
    return (
      <View style={styles.fill}>
        {header}
        <View style={styles.content}>
          <View style={styles.doneHero}>
            <View style={styles.doneCircle}>
              <Ionicons name="checkmark" size={44} color={colors.success} />
            </View>
            <Label variant="title" style={styles.center}>
              {t('handover.doneTitle')}
            </Label>
            <Label variant="muted" style={styles.center}>
              {t('handover.doneBody')}
            </Label>
          </View>
          <Button title={t('common.done')} onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  if (mode === 'scan') {
    const granted = !!permission?.granted;
    return (
      <View style={styles.fill}>
        {header}
        <View style={styles.camera}>
          {granted && !locked ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={scanning && !busy ? onScanned : undefined}
            />
          ) : null}
          {granted ? (
            <>
              <View style={styles.frame} pointerEvents="none">
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>
              <View style={styles.cameraHint} pointerEvents="none">
                <Label style={styles.cameraHintText}>
                  {busy
                    ? t('handover.checking')
                    : scanning && !locked
                      ? t('handover.pointAt', { name: buyerName })
                      : t('handover.paused')}
                </Label>
              </View>
            </>
          ) : permission ? (
            <View style={styles.cameraOff}>
              <Ionicons name="videocam-off-outline" size={40} color={colors.onPrimary} />
              <Label style={styles.cameraOffTitle}>{t('handover.cameraTitle')}</Label>
              <Label style={styles.cameraOffBody}>{t('handover.cameraBody', { name: buyerName })}</Label>
              {permission.canAskAgain ? (
                <Button variant="accent" title={t('checkIn.allowCamera')} onPress={askCamera} />
              ) : (
                <Button variant="accent" title={t('checkIn.openSettings')} onPress={() => Linking.openSettings()} />
              )}
            </View>
          ) : null}
        </View>
        <View style={styles.sheet}>
          {error ? (
            <View accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <Notice tone="danger">
                <Label style={styles.noticeText}>{error}</Label>
              </Notice>
            </View>
          ) : null}
          {lockedRow}
          {error && !locked && !busy ? <Button title={t('handover.scanAgain')} onPress={scanAgain} /> : null}
          <Label style={styles.sheetTitle}>{t('handover.cantScan')}</Label>
          <Button variant="outline" title={t('handover.typeInstead')} onPress={showCode} />
          {pickupRules ? <Label variant="small">{t('handover.scanLimit', { count: pickupRules.max_attempts })}</Label> : null}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {header}
      {order ? (
        <View style={styles.receive}>
          <Ionicons name="wallet-outline" size={24} color={colors.success} />
          <View style={styles.flex}>
            <Label variant="small">{t('handover.youReceive')}</Label>
            <Label style={styles.receiveAmount}>{formatRwf(order.price_rwf)}</Label>
          </View>
        </View>
      ) : null}

      <Label variant="subtitle" style={styles.heading}>
        {order ? t('handover.enterNamed', { name: buyerName }) : t('handover.enter')}
      </Label>
      <Label variant="small">{t('handover.askFor', { name: buyerName })}</Label>

      <Label style={styles.fieldLabel}>
        {t('handover.codeLabel')}
      </Label>
      <Pressable
        onPress={() => input.current?.focus()}
        disabled={locked}
        accessible={false}
        style={styles.boxes}>
        {Array.from({ length: LENGTH }, (_, i) => {
          const active = !locked && i === code.length;
          const filled = i < code.length;
          return (
            <View key={i} style={[styles.box, filled && styles.boxFilled, active && styles.boxActive, locked && styles.boxLocked]}>
              <Label style={styles.digit}>{code[i] ?? ''}</Label>
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={code}
          onChangeText={(text) => {
            setError(null);
            setCode(text.replace(/\D/g, '').slice(0, LENGTH));
          }}
          onSubmitEditing={submit}
          editable={!locked && !busy}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={LENGTH}
          autoFocus
          caretHidden
          accessibilityLabel={`${t('handover.codeLabel')}. ${t('handover.entered', { count: code.length })}`}
          style={styles.hiddenInput}
        />
      </Pressable>

      {cameraRefused ? (
        <Notice tone="info">
          <Label style={styles.bold}>{t('handover.cameraTitle')}</Label>
          <Label>{t('handover.cameraBody', { name: buyerName })}</Label>
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="danger">
          <Label style={styles.noticeText}>{error}</Label>
        </Notice>
      ) : null}
      {lockedRow}

      <Button title={t('handover.release')} onPress={submit} loading={busy} disabled={code.length !== LENGTH || locked} />
      <View style={styles.row}>
        <Button
          variant="outline"
          icon="qr-code-outline"
          title={t('handover.scanQr')}
          onPress={showScan}
          disabled={locked}
          style={styles.flex}
        />
        {order?.actions.cancel ? (
          <Button
            variant="danger"
            title={t('payment.cancelOrder')}
            onPress={() => router.dismissTo({ pathname: '/orders/[id]', params: { id: orderId, sheet: 'actions' } })}
            style={styles.flex}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  flex: { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  center: { textAlign: 'center' },
  receive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: c.successSoft,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  receiveAmount: { fontSize: 22, fontWeight: '800' },
  heading: { fontSize: 22, fontWeight: '800' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: c.inkMuted },
  boxes: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'space-between' },
  box: {
    flex: 1,
    maxWidth: 60,
    aspectRatio: 0.9,
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: { borderColor: c.primary },
  boxActive: { borderColor: c.primary, borderWidth: 2.5 },
  boxLocked: { backgroundColor: c.muted, borderColor: c.border },
  digit: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  hiddenInput: { position: 'absolute', opacity: 0.01, width: '100%', height: '100%' },
  noticeText: { color: c.danger, fontWeight: '600' },
  bold: { fontWeight: '700' },
  row: { flexDirection: 'row', gap: Spacing.sm },
  camera: { flex: 1, backgroundColor: c.qrDark, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  frame: { width: '62%', maxWidth: 320, aspectRatio: 1 },
  corner: { position: 'absolute', width: 48, height: 48, borderColor: c.accent },
  cornerTL: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 18 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 18 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 18 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 18 },
  cameraHint: {
    position: 'absolute',
    bottom: Spacing.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.pill,
    backgroundColor: c.overlay,
  },
  cameraHintText: { color: c.onPrimary, fontWeight: '600' },
  cameraOff: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.lg, maxWidth: 360 },
  cameraOffTitle: { color: c.onPrimary, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  cameraOffBody: { color: c.onPrimary, opacity: 0.85, textAlign: 'center' },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    marginTop: -Radius.lg,
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.sm,
  },
  sheetTitle: { fontSize: 16, fontWeight: '700' },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: c.warningSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  lockedText: { flex: 1, color: c.warning, fontWeight: '700' },
  doneHero: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl },
  doneCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: c.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
