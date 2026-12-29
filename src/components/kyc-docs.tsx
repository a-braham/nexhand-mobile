/**
 * Identity documents (organizer application, seller verification): take or choose a photo, upload
 * it with purpose `kyc` (stored privately; the app keeps the `object_key`), show progress and errors.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';

import { Label } from '@/components/ui';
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

/**
 * One document as a row (`Apply Organizer`): state icon, label (+ "optional"), and Upload / Added on the right.
 * Tapping the row takes a photo (the photo library on web); the images button picks from the library.
 */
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
  const added = !!doc?.key;
  const camera = Platform.OS !== 'web';
  return (
    <View style={[styles.doc, added && styles.docAdded]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t(spec.label)}, ${added ? t('apply.added') : camera ? t('apply.takePhoto') : t('apply.choosePhoto')}`}
        disabled={doc?.uploading}
        onPress={() => onPick(camera)}
        style={styles.docMain}>
        <View style={[styles.icon, added && styles.iconAdded]}>
          {doc?.uploading ? (
            <ActivityIndicator color={colors.primary} />
          ) : doc && !added ? (
            <Image source={{ uri: doc.uri }} style={styles.iconImage} contentFit="cover" />
          ) : (
            <Ionicons
              name={added ? 'checkmark' : spec.front ? 'person-outline' : 'cloud-upload-outline'}
              size={22}
              color={added ? colors.success : colors.ink}
            />
          )}
        </View>
        <View style={styles.fill}>
          <Label style={styles.bold}>{t(spec.label)}</Label>
          {spec.required ? null : <Label variant="small">{t('common.optional')}</Label>}
          {doc?.error ? <Label variant="error">{doc.error}</Label> : null}
        </View>
        <Label style={added ? styles.added : styles.upload}>{added ? t('apply.added') : t('apply.upload')}</Label>
      </Pressable>
      {camera && !added ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('apply.choosePhoto')}
          disabled={doc?.uploading}
          onPress={() => onPick(false)}
          hitSlop={6}
          style={styles.library}>
          <Ionicons name="images-outline" size={20} color={colors.inkMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  doc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingRight: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  docAdded: { borderColor: c.success, backgroundColor: c.successSoft },
  docMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, minHeight: 64 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconAdded: { backgroundColor: c.surface },
  iconImage: { width: 44, height: 44 },
  added: { color: c.success, fontWeight: '700' },
  upload: { color: c.primary, fontWeight: '700' },
  library: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
}));
