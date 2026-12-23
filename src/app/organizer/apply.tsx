import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Notice } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { bookingErrorMessage, organizerApi } from '@/lib/bookings';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { uploadKycDocument } from '@/lib/upload';

type DocKey = 'id_front' | 'id_back' | 'selfie' | 'rdb_certificate';
type Doc = { uri: string; key: string | null; uploading: boolean; error: string | null };

const DOCS: { key: DocKey; required: boolean; label: MessageKey; hint: MessageKey; front?: boolean }[] = [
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
  const [docs, setDocs] = useState<Partial<Record<DocKey, Doc>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setDoc = (key: DocKey, change: Partial<Doc>) =>
    setDocs((current) => ({ ...current, [key]: { ...(current[key] as Doc), ...change } }));

  const pick = async (key: DocKey, useCamera: boolean, front?: boolean) => {
    setError(null);
    let result: ImagePicker.ImagePickerResult;
    if (useCamera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError(t('sell.cameraPermission'));
        return;
      }
      result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
        cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
      });
    } else {
      result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    }
    if (result.canceled) return;
    const asset = result.assets[0];
    setDocs((current) => ({ ...current, [key]: { uri: asset.uri, key: null, uploading: true, error: null } }));
    try {
      const objectKey = await uploadKycDocument({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        mimeType: asset.mimeType,
      });
      setDoc(key, { key: objectKey, uploading: false });
    } catch (e) {
      setDoc(key, { uploading: false, error: bookingErrorMessage(t, e) });
    }
  };

  const problems: string[] = [];
  const name = orgName.trim();
  const about = description.trim();
  if (name.length < 2 || name.length > 80) problems.push(t('apply.err.orgName'));
  if (about.length < 10 || about.length > 2000) problems.push(t('apply.err.description'));
  for (const d of DOCS) if (d.required && !docs[d.key]?.key) problems.push(t('apply.err.doc', { doc: t(d.label) }));
  const uploading = Object.values(docs).some((d) => d?.uploading);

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
      {DOCS.map((d) => {
        const doc = docs[d.key];
        return (
          <View key={d.key} style={styles.doc}>
            <View style={styles.docHead}>
              {doc ? (
                <Image source={{ uri: doc.uri }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.empty]}>
                  <Ionicons name={d.key === 'selfie' ? 'person-outline' : 'document-outline'} size={22} color={Colors.textSecondary} />
                </View>
              )}
              <View style={styles.fill}>
                <Label style={styles.bold}>
                  {t(d.label)}
                  {d.required ? '' : ` (${t('common.optional')})`}
                </Label>
                <Label variant="muted" style={styles.small}>
                  {t(d.hint)}
                </Label>
                {doc?.uploading ? <ActivityIndicator color={Colors.brand} style={styles.left} /> : null}
                {doc?.key ? (
                  <Label style={[styles.small, styles.ok]}>{t('apply.uploaded')}</Label>
                ) : null}
                {doc?.error ? <Label variant="error">{doc.error}</Label> : null}
              </View>
            </View>
            <View style={styles.row}>
              {Platform.OS !== 'web' ? (
                <View style={styles.fill}>
                  <Button
                    variant="secondary"
                    title={t('apply.takePhoto')}
                    onPress={() => pick(d.key, true, d.front)}
                    disabled={doc?.uploading}
                  />
                </View>
              ) : null}
              <View style={styles.fill}>
                <Button
                  variant="secondary"
                  title={t('apply.choosePhoto')}
                  onPress={() => pick(d.key, false)}
                  disabled={doc?.uploading}
                />
              </View>
            </View>
          </View>
        );
      })}

      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={t('apply.submit')} onPress={submit} loading={saving} disabled={uploading} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl },
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  ok: { color: Colors.brand, fontWeight: '600' },
  left: { alignSelf: 'flex-start' },
  multiline: { minHeight: 120, textAlignVertical: 'top', paddingTop: Spacing.sm },
  doc: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: Colors.surface },
  docHead: { flexDirection: 'row', gap: Spacing.md },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  row: { flexDirection: 'row', gap: Spacing.sm },
});
