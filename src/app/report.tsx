import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Notice } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { reports } from '@/lib/listings';
import { REPORT_REASONS, type ReportReason, type ReportTarget } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const TARGETS: ReportTarget[] = ['item', 'user', 'message', 'event', 'review'];

/**
 * Report sheet (`Report Sheet`) for an item, a member, a chat message, an event or a review (`POST /v1/reports`,
 * `/report?targetType=review&targetId=…`); `409 already_reported`. Reasons are the fixed API list.
 */
export default function ReportScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { targetType, targetId } = useLocalSearchParams<{ targetType: ReportTarget; targetId: string }>();
  const { t } = useI18n();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<'sent' | 'already' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!reason) return;
    setSending(true);
    setError(null);
    try {
      await reports.create({
        target_type: TARGETS.includes(targetType) ? targetType : 'item',
        target_id: targetId,
        reason,
        details: details.trim() || undefined,
      });
      setDone('sent');
    } catch (e) {
      if (isApiError(e, 'already_reported')) setDone('already');
      else setError(errorMessage(t, e));
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <View style={styles.content}>
        <Notice tone="success">
          <Label variant="subtitle">{done === 'sent' ? t('report.thanks') : t('report.already')}</Label>
          <Label>{t('report.thanksHint')}</Label>
        </Notice>
        <Button title={t('common.done')} onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Label variant="title" style={styles.title}>
        {t(`report.heading.${TARGETS.includes(targetType) ? targetType : 'item'}`)}
      </Label>
      <Label variant="muted">
        {targetType === 'message'
          ? t('report.messageHint')
          : targetType === 'event'
            ? t('report.eventHint')
            : t('report.anonymous')}
      </Label>
      {REPORT_REASONS.map((r) => (
        <Pressable
          key={r}
          accessibilityRole="radio"
          accessibilityState={{ checked: reason === r }}
          onPress={() => setReason(r)}
          style={[styles.option, reason === r && styles.optionSelected]}>
          <Ionicons
            name={reason === r ? 'radio-button-on' : 'radio-button-off'}
            size={24}
            color={reason === r ? colors.primary : colors.inkMuted}
          />
          <Label style={styles.optionText}>{t(`report.reason.${r}`)}</Label>
        </Pressable>
      ))}
      <Input
        value={details}
        onChangeText={setDetails}
        placeholder={t('report.details')}
        multiline
        maxLength={1000}
        style={styles.details}
      />
      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('report.submit')} onPress={submit} loading={sending} disabled={!reason} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.sm + 2, backgroundColor: c.surface, flexGrow: 1 },
  title: { fontSize: 24 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  optionSelected: { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primarySoft },
  optionText: { fontWeight: '700', flexShrink: 1 },
  details: { minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
