/**
 * Identity documents (organizer application, seller verification): take or choose a photo, upload
 * it with purpose `kyc` (stored privately; the app keeps the `object_key`), show progress and errors.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { uploadKycDocument } from '@/lib/upload';
import { makeStyles, useColors } from '@/lib/theme';

export type KycDoc = { uri: string; key: string | null; uploading: boolean; error: string | null };
export type KycDocSpec<K extends string> = { key: K; required: boolean; label: MessageKey; hint: MessageKey; front?: boolean };

/** The documents picked so far, `pick` to add or replace one, and a permission / upload error. */
export function useKycDocs<K extends string>() {
  const { t } = useI18n();
  const [docs, setDocs] = useState<Partial<Record<K, KycDoc>>>({});
  const [error, setError] = useState<string | null>(null);

  const setDoc = useCallback(
    (key: K, change: Partial<KycDoc>) =>
      setDocs((current) => ({ ...current, [key]: { ...(current[key] as KycDoc), ...change } })),
    []
  );

  const pick = async (key: K, useCamera: boolean, front?: boolean) => {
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
      setDoc(key, { uploading: false, error: errorMessage(t, e) });
    }
  };

  const uploading = Object.values<KycDoc | undefined>(docs).some((d) => d?.uploading);
  return { docs, pick, uploading, error };
}

/** One document: thumbnail, label and hint, state, Take photo / Choose photo. */
export function KycDocField<K extends string>({
  spec,
  doc,
  onPick,
}: {
  spec: KycDocSpec<K>;
  doc: KycDoc | undefined;
  onPick: (useCamera: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.doc}>
      <View style={styles.docHead}>
        {doc ? (
          <Image source={{ uri: doc.uri }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.empty]}>
            <Ionicons name={spec.front ? 'person-outline' : 'document-outline'} size={22} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.fill}>
          <Label style={styles.bold}>
            {t(spec.label)}
            {spec.required ? '' : ` (${t('common.optional')})`}
          </Label>
          <Label variant="muted" style={styles.small}>
            {t(spec.hint)}
          </Label>
          {doc?.uploading ? <ActivityIndicator color={colors.primary} style={styles.left} /> : null}
          {doc?.key ? <Label style={[styles.small, styles.ok]}>{t('apply.uploaded')}</Label> : null}
          {doc?.error ? <Label variant="error">{doc.error}</Label> : null}
        </View>
      </View>
      <View style={styles.row}>
        {Platform.OS !== 'web' ? (
          <View style={styles.fill}>
            <Button variant="secondary" title={t('apply.takePhoto')} onPress={() => onPick(true)} disabled={doc?.uploading} />
          </View>
        ) : null}
        <View style={styles.fill}>
          <Button variant="secondary" title={t('apply.choosePhoto')} onPress={() => onPick(false)} disabled={doc?.uploading} />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  ok: { color: c.primary, fontWeight: '600' },
  left: { alignSelf: 'flex-start' },
  doc: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: c.muted },
  docHead: { flexDirection: 'row', gap: Spacing.md },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface },
  row: { flexDirection: 'row', gap: Spacing.sm },
}));
