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

/** Report sheet for an item, a member, a chat message or a yard sale (`POST /v1/reports`); `409 already_reported`. */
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
        target_type: targetType === 'user' || targetType === 'message' || targetType === 'event' ? targetType : 'item',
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
      <Label variant="muted">{targetType === 'message' ? t('report.messageHint') : targetType === 'event' ? t('report.eventHint') : t('report.hint')}</Label>
      {REPORT_REASONS.map((r) => (
        <Pressable
          key={r}
          accessibilityRole="radio"
          accessibilityState={{ checked: reason === r }}
          onPress={() => setReason(r)}
          style={[styles.option, reason === r && styles.optionSelected]}>
          <Ionicons
            name={reason === r ? 'radio-button-on' : 'radio-button-off'}
            size={20}
            color={reason === r ? colors.primary : colors.inkMuted}
          />
          <Label>{t(`report.reason.${r}`)}</Label>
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
  content: { padding: Spacing.md, gap: Spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
  },
  optionSelected: { borderColor: c.primary, backgroundColor: c.primarySoft },
  details: { minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
