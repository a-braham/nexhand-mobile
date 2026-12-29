/**
 * Up to N dispute photos: library (and camera on phones), compressed, uploaded with
 * purpose `evidence` as soon as they're picked. The parent gets the uploaded URLs.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { compressPhoto, uploadImage } from '@/lib/upload';
import { makeStyles, useColors } from '@/lib/theme';

type Slot = { key: number; uri: string; url?: string; failed?: boolean };

let counter = 0;

export function EvidencePhotos({
  max = 6,
  onChange,
}: {
  max?: number;
  /** Uploaded URLs, and whether uploads are still running. (Remount with a new `key` to clear.) */
  onChange: (urls: string[], uploading: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef(Promise.resolve());
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    onChangeRef.current(
      slots.filter((s) => s.url).map((s) => s.url!),
      slots.some((s) => !s.url && !s.failed)
    );
  }, [slots]);

  const update = (key: number, patch: Partial<Slot>) =>
    setSlots((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  const add = (assets: ImagePicker.ImagePickerAsset[]) => {
    const room = max - slots.length;
    const added = assets.slice(0, room).map((a) => ({ key: ++counter, uri: a.uri, asset: a }));
    setSlots((list) => [...list, ...added.map(({ key, uri }) => ({ key, uri }))]);
    for (const { key, asset } of added) {
      queue.current = queue.current.then(async () => {
        try {
          const small = await compressPhoto(asset.uri, asset.width, asset.height);
          update(key, { url: await uploadImage(small.uri, 'evidence', 'image/jpeg') });
        } catch (e) {
          update(key, { failed: true });
          setError(errorMessage(t, e));
        }
      });
    }
  };

  const pick = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('profile.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: max - slots.length,
      quality: 1,
    });
    if (!result.canceled) add(result.assets);
  };

  const camera = async () => {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError(t('sell.cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (!result.canceled) add(result.assets);
  };

  return (
    <View style={styles.wrap}>
      {slots.length > 0 ? (
        <View style={styles.grid}>
          {slots.map((slot) => (
            <View key={slot.key} style={styles.thumbWrap}>
              <Image source={{ uri: slot.uri }} style={styles.thumb} contentFit="cover" />
              {!slot.url && !slot.failed ? (
                <View style={styles.overlay}>
                  <ActivityIndicator color={colors.onPrimary} />
                </View>
              ) : null}
              {slot.failed ? (
                <View style={styles.overlay}>
                  <Ionicons name="alert-circle" size={22} color={colors.onPrimary} />
                </View>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('sell.removePhoto')}
                onPress={() => setSlots((list) => list.filter((s) => s.key !== slot.key))}
                style={styles.remove}
                hitSlop={6}>
                <Ionicons name="close" size={14} color={colors.onPrimary} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {slots.length < max ? (
        <View style={styles.buttons}>
          {Platform.OS !== 'web' ? (
            <View style={styles.fill}>
              <Button variant="secondary" title={t('sell.takePhoto')} onPress={camera} />
            </View>
          ) : null}
          <View style={styles.fill}>
            <Button variant="secondary" title={t('dispute.addPhotos', { count: max - slots.length })} onPress={pick} />
          </View>
        </View>
      ) : null}
      {error ? <Label variant="error">{error}</Label> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: Spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  thumbWrap: { width: 72, height: 72 },
  thumb: { width: 72, height: 72, borderRadius: Radius.sm, backgroundColor: c.muted },
  overlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radius.sm,
    backgroundColor: c.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  fill: { flex: 1 },
}));
