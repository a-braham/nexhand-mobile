import { router } from 'expo-router';
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import { Notice } from '@/components/common';
import { KycDocField, useKycDocs, type KycDocSpec } from '@/components/kyc-docs';
import { Button, Input, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { bookingErrorMessage, organizerApi } from '@/lib/bookings';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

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
  const styles = useStyles();
  const colors = useColors();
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

      <Label style={styles.field}>{t('apply.orgName')}</Label>
      <Input value={orgName} onChangeText={setOrgName} maxLength={80} placeholder={t('apply.orgNamePlaceholder')} />

      <Label style={styles.field}>{t('apply.description')}</Label>
      <Input
        value={description}
        onChangeText={setDescription}
        maxLength={2000}
        multiline
        placeholder={t('apply.descriptionPlaceholder')}
        style={styles.multiline}
      />

      <Label style={styles.field}>
        {t('apply.venues')} ({t('common.optional')})
      </Label>
      <Input value={venues} onChangeText={setVenues} maxLength={500} placeholder={t('apply.venuesPlaceholder')} />

      <Label variant="label" style={styles.docsLabel}>
        {t('apply.documentsPrivate')}
      </Label>
      {DOCS.map((d) => (
        <KycDocField key={d.key} spec={d} doc={docs[d.key]} onPick={(camera) => pick(d.key, camera, d.front)} />
      ))}
      <Notice tone="warning">
        <View style={styles.lockRow}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.warning} />
          <Label style={styles.lockText}>{t('apply.privacyLogged')}</Label>
        </View>
      </Notice>

      {docError ? <Label variant="error">{docError}</Label> : null}
      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('apply.submit')} onPress={submit} loading={saving} disabled={uploading} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl, backgroundColor: c.canvas, flexGrow: 1 },
  multiline: { minHeight: 100, textAlignVertical: 'top', paddingTop: Spacing.sm },
  field: { fontSize: 14, fontWeight: '700', color: c.inkMuted, marginTop: Spacing.xs },
  docsLabel: { marginTop: Spacing.md },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  lockText: { flex: 1, fontWeight: '600', color: c.warning, fontSize: 14 },
}));
