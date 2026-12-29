import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/common';
import { Button, Input, Label, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth, useUser } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatPhone } from '@/lib/phone';
import { makeStyles } from '@/lib/theme';
import { compressPhoto, uploadImage } from '@/lib/upload';

/** Edit profile: photo and name (`PATCH /v1/me`). The phone number can't be changed here. */
export default function EditProfileScreen() {
  const styles = useStyles();
  const user = useUser();
  const { updateMe } = useAuth();
  const { t } = useI18n();
  const [name, setName] = useState(user.name ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: () => Promise<void>) => {
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'));
    }
  };

  const saveName = () =>
    run(async () => {
      setSaving(true);
      setSaved(false);
      try {
        await updateMe({ name: name.trim() });
        setSaved(true);
      } finally {
        setSaving(false);
      }
    });

  const changePhoto = () =>
    run(async () => {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(t('profile.photoPermission'));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      setUploading(true);
      try {
        // Square crop from the picker; 512 px JPEG keeps avatars well under the 5 MB limit.
        const small = await compressPhoto(asset.uri, asset.width, asset.height, 512);
        const url = await uploadImage(small.uri, 'avatar', 'image/jpeg');
        await updateMe({ avatar_url: url });
      } finally {
        setUploading(false);
      }
    });

  const nameChanged = name.trim() !== (user.name ?? '') && name.trim().length > 0;

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={changePhoto} disabled={uploading} accessibilityLabel={t('profile.changePhoto')}>
          <Avatar uri={user.avatar_url} name={user.name} size={96} />
        </Pressable>
        <Button
          variant="link"
          title={uploading ? t('profile.uploading') : t('profile.changePhoto')}
          onPress={changePhoto}
          disabled={uploading}
        />
        <Label variant="small">{formatPhone(user.phone)}</Label>
      </View>
      <Label variant="label">{t('profile.name')}</Label>
      <Input
        value={name}
        onChangeText={(value) => {
          setName(value);
          setSaved(false);
        }}
        placeholder={t('profile.namePlaceholder')}
        maxLength={80}
        autoComplete="name"
        textContentType="name"
      />
      <Button
        title={saved ? t('profile.saved') : t('profile.save')}
        onPress={saveName}
        loading={saving}
        disabled={!nameChanged}
      />
      {error ? <Label variant="error">{error}</Label> : null}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  header: { alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm },
}));
