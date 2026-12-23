import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Notice } from '@/components/common';
import { KycDocField, useKycDocs, type KycDocSpec } from '@/components/kyc-docs';
import { Button, Input, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { bookingErrorMessage, organizerApi } from '@/lib/bookings';
import { useI18n } from '@/lib/i18n';

type DocKey = 'id_front' | 'id_back' | 'selfie' | 'rdb_certificate';

const DOCS: KycDocSpec<DocKey>[] = [
  { key: 'id_front', required: true, label: 'apply.doc.id_front', hint: 'apply.doc.id_frontHint' },
  { key: 'id_back', required: false, label: 'apply.doc.id_back', hint: 'apply.doc.id_backHint' },
  { key: 'selfie', required: true, label: 'apply.doc.selfie', hint: 'apply.doc.selfieHint', front: true },
  { key: 'rdb_certificate', required: false, label: 'apply.doc.rdb_certificate', hint: 'apply.doc.rdb_certificateHint' },
];

/**
 * Apply to become an organizer (API-M4.md §1): organization details, ID (front, optional back), a
 * selfie and optionally the RDB certificate. Documents go up with purpose `kyc` (stored privately;
 * the app sends their `object_key`s). Staff review it; the result arrives as a notification.
 * Photos only here (no PDF picker in the app); a PDF certificate can be sent from the web.
 */
export default function ApplyScreen() {
  const { t } = useI18n();
  const [orgName, setOrgName] = useState('');
  const [description, setDescription] = useState('');
  const [venues, setVenues] = useState('');
  const { docs, pick, uploading, error: docError } = useKycDocs<DocKey>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problems: string[] = [];
  const name = orgName.trim();
  const about = description.trim();
  if (name.length < 2 || name.length > 80) problems.push(t('apply.err.orgName'));
  if (about.length < 10 || about.length > 2000) problems.push(t('apply.err.description'));
  for (const d of DOCS) if (d.required && !docs[d.key]?.key) problems.push(t('apply.err.doc', { doc: t(d.label) }));

  const submit = async () => {
    if (problems.length || uploading) {
      setError(problems.join('\n'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await organizerApi.apply({
        org_name: name,
        description: about,
        usual_venues: venues.trim() || undefined,
        id_front_key: docs.id_front!.key!,
        id_back_key: docs.id_back?.key ?? undefined,
        selfie_key: docs.selfie!.key!,
        rdb_certificate_key: docs.rdb_certificate?.key ?? undefined,
      });
      router.back();
    } catch (e) {
      setError(bookingErrorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Label variant="muted">{t('apply.intro')}</Label>

      <Label variant="label">{t('apply.orgName')}</Label>
      <Input value={orgName} onChangeText={setOrgName} maxLength={80} placeholder={t('apply.orgNamePlaceholder')} />

      <Label variant="label">{t('apply.description')}</Label>
      <Input
        value={description}
        onChangeText={setDescription}
        maxLength={2000}
        multiline
        placeholder={t('apply.descriptionPlaceholder')}
        style={styles.multiline}
      />

      <Label variant="label">
        {t('apply.venues')} ({t('common.optional')})
      </Label>
      <Input value={venues} onChangeText={setVenues} maxLength={500} placeholder={t('apply.venuesPlaceholder')} />

      <Label variant="subtitle">{t('apply.documents')}</Label>
      <Notice tone="info">
        <Label>{t('apply.privacy')}</Label>
      </Notice>
      {DOCS.map((d) => (
        <KycDocField key={d.key} spec={d} doc={docs[d.key]} onPick={(camera) => pick(d.key, camera, d.front)} />
      ))}

      {docError ? <Label variant="error">{docError}</Label> : null}
      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('apply.submit')} onPress={submit} loading={saving} disabled={uploading} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl },
  multiline: { minHeight: 120, textAlignVertical: 'top', paddingTop: Spacing.sm },
});
