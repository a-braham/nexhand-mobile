import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, RefreshControl, ScrollView, View } from 'react-native';

import { ErrorView, LoadingView, Notice } from '@/components/common';
import { KycDocField, useKycDocs, type KycDocSpec } from '@/components/kyc-docs';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth, useUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, verificationApi } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import type { Verification } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type DocKey = 'id_front' | 'id_back' | 'selfie';

const DOCS: KycDocSpec<DocKey>[] = [
  { key: 'id_front', required: true, label: 'apply.doc.id_front', hint: 'apply.doc.id_frontHint' },
  { key: 'id_back', required: false, label: 'apply.doc.id_back', hint: 'apply.doc.id_backHint' },
  { key: 'selfie', required: true, label: 'apply.doc.selfie', hint: 'verification.selfieHint', front: true },
];

/**
 * Profile → Seller verification (API-M5.md §1): the latest application's status (pending, approved,
 * rejected or revoked with the reason), and the form (ID front, optional back, selfie; uploads with
 * purpose `kyc`, private) when there is none or the last one was rejected or revoked.
 * `verification.*` notifications refresh it and the roles in the session.
 */
export default function VerificationScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const me = useUser();
  const { refreshUser } = useAuth();
  const [verification, setVerification] = useState<Verification | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const { docs, pick, uploading, error: docError } = useKycDocs<DocKey>();

  const verifiedRole = me.roles.includes('verified_seller');

  const load = useCallback(async () => {
    try {
      const next = await verificationApi.get();
      setVerification(next);
      setLoadError(null);
      // Keep the session's roles in step with the badge.
      const approved = next?.status === 'approved';
      if (approved !== verifiedRole) refreshUser().catch(() => undefined);
    } catch (e) {
      setLoadError(marketErrorMessage(t, e));
    }
  }, [t, verifiedRole, refreshUser]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (e.type === 'resync' || (e.type === 'notification.new' && e.notification.kind.startsWith('verification.'))) load();
  });

  if (verification === undefined) return loadError ? <ErrorView message={loadError} onRetry={load} /> : <LoadingView />;

  const problems: string[] = [];
  if (!me.name?.trim()) problems.push(t('verification.needName'));
  for (const d of DOCS) if (d.required && !docs[d.key]?.key) problems.push(t('apply.err.doc', { doc: t(d.label) }));

  const submit = async () => {
    if (problems.length || uploading) {
      setError(problems.join('\n'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setVerification(
        await verificationApi.apply({
          id_front_key: docs.id_front!.key!,
          id_back_key: docs.id_back?.key ?? undefined,
          selfie_key: docs.selfie!.key!,
        })
      );
      setApplying(false);
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  const doneCount = DOCS.filter((d) => docs[d.key]?.key).length;
  const status = verification?.status;
  const canApply = !verification || status === 'rejected' || status === 'revoked';
  const showForm = canApply && (applying || !verification);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      {status === 'approved' ? (
        <Notice tone="success">
          <View style={styles.titleRow}>
            <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
            <Label variant="subtitle">{t('verification.approvedTitle')}</Label>
          </View>
          <Label>{t('verification.approvedBody')}</Label>
          {verification?.reviewed_at ? (
            <Label variant="muted" style={styles.small}>
              {formatDateTime(verification.reviewed_at, locale)}
            </Label>
          ) : null}
          <Button title={t('storefront.mine')} onPress={() => router.push('/my-storefront')} />
        </Notice>
      ) : null}
      {status === 'pending' ? (
        <Notice tone="info">
          <Label variant="subtitle">{t('verification.pendingTitle')}</Label>
          <Label>{t('verification.pendingBody')}</Label>
          <Label variant="muted" style={styles.small}>
            {t('verification.sentAt', { time: formatDateTime(verification!.created_at, locale) })}
          </Label>
        </Notice>
      ) : null}
      {status === 'rejected' || status === 'revoked' ? (
        <Notice tone="danger">
          <Label variant="subtitle">
            {status === 'rejected' ? t('verification.rejectedTitle') : t('verification.revokedTitle')}
          </Label>
          {verification?.reason ? <Label>{verification.reason}</Label> : null}
          <Label>{t('verification.applyAgainHint')}</Label>
        </Notice>
      ) : null}

      {!verification ? (
        <View style={styles.section}>
          <Label variant="subtitle">{t('verification.pitchTitle')}</Label>
          <Label>{t('verification.pitchBody')}</Label>
        </View>
      ) : null}

      {canApply && !showForm ? (
        <Button title={t('verification.applyAgain')} onPress={() => setApplying(true)} />
      ) : null}

      {showForm ? (
        <View style={styles.section}>
          <Notice tone="info">
            <Label>{t('verification.privacy')}</Label>
          </Notice>
          {!me.name?.trim() ? (
            <Notice tone="warning">
              <Label>{t('verification.needName')}</Label>
              <Button variant="link" title={t('tabs.profile')} onPress={() => router.navigate('/profile')} />
            </Notice>
          ) : null}
          <View style={styles.steps} accessibilityLabel={t('verification.progress', { done: doneCount, total: DOCS.length })}>
            {DOCS.map((d) => (
              <View key={d.key} style={[styles.step, docs[d.key]?.key ? styles.stepDone : null]} />
            ))}
          </View>
          {DOCS.filter((d) => !d.front).map((d) => (
            <KycDocField key={d.key} spec={d} doc={docs[d.key]} onPick={(camera) => pick(d.key, camera, d.front)} />
          ))}
          <Label variant="subtitle">{t('verification.selfieTitle')}</Label>
          {docs.selfie?.key ? (
            <KycDocField spec={DOCS[2]} doc={docs.selfie} onPick={(camera) => pick('selfie', camera, true)} />
          ) : (
            <>
              <View style={styles.selfie} accessibilityLabel={t('verification.selfieGuide')}>
                <View style={styles.oval}>
                  <View style={styles.face}>
                    <Ionicons name="person-outline" size={32} color={colors.inkMuted} />
                  </View>
                </View>
                <View style={styles.selfieTip}>
                  <Label style={styles.selfieTipText}>{t('verification.selfieGuide')}</Label>
                </View>
              </View>
              {docs.selfie?.error ? <Label variant="error">{docs.selfie.error}</Label> : null}
              <Button
                title={t('verification.takeSelfie')}
                onPress={() => pick('selfie', Platform.OS !== 'web', true)}
                loading={docs.selfie?.uploading}
              />
            </>
          )}
          {docError ? <Label variant="error">{docError}</Label> : null}
          {error ? <Label variant="error">{error}</Label> : null}
          <Button title={t('verification.submit')} onPress={submit} loading={saving} disabled={uploading} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl, backgroundColor: c.canvas, flexGrow: 1 },
  section: { gap: Spacing.sm + 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  small: { fontSize: 13 },
  steps: { flexDirection: 'row', gap: Spacing.sm },
  step: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.muted },
  stepDone: { backgroundColor: c.primary },
  selfie: {
    aspectRatio: 1.05,
    borderRadius: Radius.lg,
    backgroundColor: c.qrDark,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  oval: {
    width: '58%',
    aspectRatio: 0.78,
    borderRadius: 999,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  face: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  selfieTip: {
    position: 'absolute',
    bottom: Spacing.md,
    marginHorizontal: Spacing.md,
    backgroundColor: c.overlay,
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  selfieTipText: { color: c.onPrimary, fontWeight: '600', fontSize: 14, textAlign: 'center' },
}));
