import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';

import { Notice } from '@/components/common';
import { EvidencePhotos } from '@/components/evidence-photos';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { disputesApi } from '@/lib/orders';
import { DISPUTE_REASONS, type DisputeReason } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

const MIN_DETAILS = 10;
const MAX_DETAILS = 2000;

/** Open a dispute on a paid order: reason, what happened, up to 6 photos (uploads purpose `evidence`). */
export default function NewDisputeScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { t } = useI18n();
  const [reason, setReason] = useState<DisputeReason | null>(null);
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = details.trim();
  const valid = !!reason && trimmed.length >= MIN_DETAILS && !uploading;

  const submit = async () => {
    if (!reason) return;
    if (trimmed.length < MIN_DETAILS) {
      setError(t('dispute.detailsTooShort', { count: MIN_DETAILS }));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const dispute = await disputesApi.open(orderId, { reason, details: trimmed, photos });
      router.replace({ pathname: '/dispute/[id]', params: { id: dispute.id } });
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Notice tone="info">
        <Label>{t('dispute.intro')}</Label>
      </Notice>
      <Label variant="label">{t('dispute.reason')}</Label>
      {DISPUTE_REASONS.map((r) => (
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
          <Label>{t(`disputeReason.${r}`)}</Label>
        </Pressable>
      ))}
      <Label variant="label">{t('dispute.details')}</Label>
      <Input
        value={details}
        onChangeText={setDetails}
        placeholder={t('dispute.detailsPlaceholder')}
        accessibilityLabel={t('dispute.details')}
        multiline
        maxLength={MAX_DETAILS}
        style={styles.details}
      />
      <Label variant="muted" style={styles.small}>
        {t('dispute.detailsCount', { count: trimmed.length, max: MAX_DETAILS, min: MIN_DETAILS })}
      </Label>
      <Label variant="label">{t('dispute.photos')}</Label>
      <EvidencePhotos
        onChange={(urls, busy) => {
          setPhotos(urls);
          setUploading(busy);
        }}
      />
      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('dispute.submit')} onPress={submit} loading={sending} disabled={!valid} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl },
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
  details: { minHeight: 120, textAlignVertical: 'top', paddingTop: Spacing.sm },
  small: { fontSize: 13 },
}));
