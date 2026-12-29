import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Linking from 'expo-linking';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Avatar, Badge, Notice, Segmented } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { bookingErrorMessage, bookingsApi, CHECK_IN_ERRORS, parseCheckInQr } from '@/lib/bookings';
import { usePricing } from '@/lib/catalog';
import { formatRwf } from '@/lib/format';
import { isMessageKey, useI18n, type MessageKey } from '@/lib/i18n';
import type { Booking } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Result =
  | { ok: true; booking: Booking }
  | { ok: false; code: string; title: string; body: string };

/** After a result, scanning starts again on its own after this long. */
const RESUME_MS = 3500;

/**
 * Check sellers in at one of my pop-ups (API-M4.md §4): scan the seller's QR with the camera
 * (`POST /v1/events/{id}/check-in { qr }`) or type the 6-digit code (`{ code }`). Each result is
 * shown big and clear: checked in, or which of `code_not_found`, `already_checked_in`,
 * `check_in_closed`, `not_confirmed` it was.
 */
export default function CheckInScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { eventId, title } = useLocalSearchParams<{ eventId: string; title?: string }>();
  const { t } = useI18n();
  const [permission, requestPermission] = useCameraPermissions();
  // The check-in window (`events.check_in_opens_hours`, M6a.1) for the `check_in_closed` hint.
  const checkInHours = usePricing().data?.events.check_in_opens_hours;
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(true);
  const [mode, setMode] = useState<'scan' | 'code'>('scan');
  const [roster, setRoster] = useState<Booking[] | null>(null);
  const lastScan = useRef<{ text: string; at: number } | null>(null);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    },
    []
  );

  // Who is expected: confirmed and checked-in bookings, for the progress bar and "Next to check in".
  const loadRoster = useCallback(async () => {
    try {
      const page = await bookingsApi.forEvent(eventId, { limit: 100 });
      setRoster(page.data.filter((b) => b.status === 'confirmed' || b.status === 'checked_in'));
    } catch {
      // optional
    }
  }, [eventId]);
  useFocusEffect(
    useCallback(() => {
      loadRoster();
    }, [loadRoster])
  );

  const fail = useCallback(
    (error: unknown): Result => {
      if (error instanceof ApiError && (CHECK_IN_ERRORS as readonly string[]).includes(error.code)) {
        const key = `checkIn.error.${error.code}`;
        return {
          ok: false,
          code: error.code,
          title: isMessageKey(`${key}.title`) ? t(`${key}.title` as MessageKey) : t('common.error'),
          body: error.detail ?? '',
        };
      }
      return { ok: false, code: 'other', title: t('checkIn.error.other'), body: bookingErrorMessage(t, error) };
    },
    [t]
  );

  const submit = useCallback(
    async (body: { code: string } | { qr: string }) => {
      setBusy(true);
      setScanning(false);
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
      try {
        const booking = await bookingsApi.checkIn(eventId, body);
        setResult({ ok: true, booking });
        if ('code' in body) setCode('');
        loadRoster();
      } catch (e) {
        setResult(fail(e));
      } finally {
        setBusy(false);
        resumeTimer.current = setTimeout(() => setScanning(true), RESUME_MS);
      }
    },
    [eventId, fail, loadRoster]
  );

  const onScanned = useCallback(
    ({ data }: BarcodeScanningResult) => {
      if (!scanning || busy) return;
      const now = Date.now();
      // The same code stays in view: don't send it again and again.
      if (lastScan.current && lastScan.current.text === data && now - lastScan.current.at < 10_000) return;
      lastScan.current = { text: data, at: now };
      if (!parseCheckInQr(data)) {
        setScanning(false);
        setResult({ ok: false, code: 'not_nexhand', title: t('checkIn.error.notNexhand.title'), body: t('checkIn.error.notNexhand.body') });
        if (resumeTimer.current) clearTimeout(resumeTimer.current);
        resumeTimer.current = setTimeout(() => setScanning(true), RESUME_MS);
        return;
      }
      submit({ qr: data });
    },
    [busy, scanning, submit, t]
  );

  const digits = code.replace(/\D/g, '');
  const checkedIn = roster?.filter((b) => b.status === 'checked_in').length ?? 0;
  const submitCode = () => {
    if (digits.length !== 6) {
      setResult({ ok: false, code: 'format', title: t('checkIn.error.format'), body: '' });
      return;
    }
    submit({ code: digits });
  };

  const scanNext = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    lastScan.current = null;
    setResult(null);
    setScanning(true);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('organizer.checkIn') }} />
      {title ? <Label variant="subtitle">{title}</Label> : null}

      {/* Camera */}
      {mode !== 'scan' || !permission ? null : permission.granted ? (
        <View style={styles.cameraWrap}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scanning && !busy ? onScanned : undefined}
          />
          <View style={styles.frame} pointerEvents="none">
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
            <View style={styles.scanLine} />
          </View>
          <View style={styles.cameraHint} pointerEvents="none">
            <Label style={styles.cameraHintText}>
              {busy ? t('checkIn.checking') : scanning ? t('checkIn.pointAtQr') : t('checkIn.paused')}
            </Label>
          </View>
        </View>
      ) : (
        <Notice tone="info">
          <Label style={styles.bold}>{t('checkIn.cameraTitle')}</Label>
          <Label>{t('checkIn.cameraBody')}</Label>
          {permission.canAskAgain ? (
            <Button title={t('checkIn.allowCamera')} onPress={requestPermission} />
          ) : (
            <Button title={t('checkIn.openSettings')} onPress={() => Linking.openSettings()} />
          )}
        </Notice>
      )}

      {/* Result */}
      {result ? (
        <View
          style={[styles.result, result.ok ? styles.resultOk : styles.resultFail]}
          accessibilityLiveRegion="assertive"
          accessibilityRole="alert">
          <Ionicons
            name={result.ok ? 'checkmark-circle' : result.code === 'already_checked_in' ? 'alert-circle' : 'close-circle'}
            size={48}
            color={result.ok ? colors.primary : result.code === 'already_checked_in' ? colors.warning : colors.danger}
          />
          {result.ok ? (
            <>
              <Label variant="subtitle" style={styles.center}>
                {t('checkIn.success', { name: result.booking.seller.name || t('chat.someone') })}
              </Label>
              <Label style={styles.center}>{result.booking.table_type.name}</Label>
              {result.booking.deposit_rwf > 0 ? (
                <Label variant="muted" style={styles.center}>
                  {t('checkIn.depositBack', { amount: formatRwf(result.booking.deposit_rwf) })}
                </Label>
              ) : null}
            </>
          ) : (
            <>
              <Label variant="subtitle" style={styles.center}>
                {result.title}
              </Label>
              {result.body ? <Label style={styles.center}>{result.body}</Label> : null}
              {isMessageKey(`checkIn.error.${result.code}.hint`) &&
              (result.code !== 'check_in_closed' || checkInHours != null) ? (
                <Label variant="muted" style={styles.center}>
                  {t(`checkIn.error.${result.code}.hint` as MessageKey, { count: checkInHours ?? 0 })}
                </Label>
              ) : null}
            </>
          )}
          <Button variant="secondary" title={t('checkIn.next')} onPress={scanNext} />
        </View>
      ) : null}

      {/* Progress */}
      {roster && roster.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.progressRow}>
            <Label variant="muted">{t('checkIn.progress')}</Label>
            <Label style={styles.progressCount}>
              {t('checkIn.progressCount', { done: checkedIn, total: roster.length })}
            </Label>
          </View>
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${Math.round((checkedIn / roster.length) * 100)}%` }]} />
          </View>
        </View>
      ) : null}

      <Segmented
        value={mode}
        options={[
          { value: 'scan', label: t('checkIn.modeScan') },
          { value: 'code', label: t('checkIn.modeCode') },
        ]}
        onChange={setMode}
      />

      {/* Manual code */}
      {mode === 'code' ? (
        <View style={styles.section}>
          <Label variant="muted">{t('checkIn.manualHint')}</Label>
          <Input
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="123456"
            accessibilityLabel={t('checkIn.manualTitle')}
            style={styles.codeInput}
            onSubmitEditing={submitCode}
          />
          <Button title={t('checkIn.submitCode')} onPress={submitCode} loading={busy} disabled={digits.length !== 6} />
        </View>
      ) : null}

      {/* Next to check in */}
      {roster && roster.some((b) => b.status === 'confirmed') ? (
        <View style={styles.section}>
          <Label variant="label">{t('checkIn.next.title')}</Label>
          {roster
            .filter((b) => b.status === 'confirmed')
            .map((b) => (
              <View key={b.id} style={styles.person}>
                <Avatar uri={b.seller.avatar_url} name={b.seller.name} size={40} />
                <View style={styles.fill}>
                  <Label style={styles.bold} numberOfLines={1}>
                    {b.seller.name || t('chat.someone')}
                  </Label>
                  <Label variant="small">{b.table_type.name}</Label>
                </View>
                <Badge label={t('checkIn.notYet')} />
              </View>
            ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl, backgroundColor: c.canvas, flexGrow: 1 },
  bold: { fontWeight: '600' },
  center: { textAlign: 'center' },
  section: { gap: Spacing.sm },
  cameraWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: c.qrDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: { width: '62%', aspectRatio: 1 },
  cameraHint: {
    position: 'absolute',
    bottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    backgroundColor: c.overlay,
  },
  cameraHintText: { color: c.onPrimary, fontWeight: '600' },
  result: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.lg, borderRadius: Radius.lg },
  fill: { flex: 1 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressCount: { fontSize: 18, fontWeight: '800' },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.muted, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: c.primary },
  person: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 6 },
  corner: { position: 'absolute', width: 40, height: 40, borderColor: c.accent },
  cornerTL: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 16 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 16 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 16 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 16 },
  scanLine: { position: 'absolute', left: 12, right: 12, top: '50%', height: 3, backgroundColor: c.accent },
  resultOk: { backgroundColor: c.primarySoft },
  resultFail: { backgroundColor: c.dangerSoft },
  codeInput: { fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: '700' },
}));
