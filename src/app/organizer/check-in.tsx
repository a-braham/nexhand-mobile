import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Linking from 'expo-linking';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Notice } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { bookingErrorMessage, bookingsApi, CHECK_IN_ERRORS, parseCheckInQr } from '@/lib/bookings';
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
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(true);
  const lastScan = useRef<{ text: string; at: number } | null>(null);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    },
    []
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
      } catch (e) {
        setResult(fail(e));
      } finally {
        setBusy(false);
        resumeTimer.current = setTimeout(() => setScanning(true), RESUME_MS);
      }
    },
    [eventId, fail]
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
      {!permission ? null : permission.granted ? (
        <View style={styles.cameraWrap}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scanning && !busy ? onScanned : undefined}
          />
          <View style={styles.frame} pointerEvents="none" />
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
              {isMessageKey(`checkIn.error.${result.code}.hint`) ? (
                <Label variant="muted" style={styles.center}>
                  {t(`checkIn.error.${result.code}.hint` as MessageKey)}
                </Label>
              ) : null}
            </>
          )}
          <Button variant="secondary" title={t('checkIn.next')} onPress={scanNext} />
        </View>
      ) : null}

      {/* Manual code */}
      <View style={styles.section}>
        <Label variant="label">{t('checkIn.manualTitle')}</Label>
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
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  bold: { fontWeight: '600' },
  center: { textAlign: 'center' },
  section: { gap: Spacing.sm },
  cameraWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    width: '62%',
    aspectRatio: 1,
    borderWidth: 3,
    borderColor: c.onPrimary,
    borderRadius: Radius.md,
  },
  cameraHint: {
    position: 'absolute',
    bottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    backgroundColor: c.overlay,
  },
  cameraHintText: { color: c.onPrimary, fontWeight: '600' },
  result: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.lg, borderRadius: Radius.md },
  resultOk: { backgroundColor: c.primarySoft },
  resultFail: { backgroundColor: c.dangerSoft },
  codeInput: { fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: '700' },
}));
