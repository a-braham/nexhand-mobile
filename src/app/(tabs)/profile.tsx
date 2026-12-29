import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ListRow } from '@/components/common';
import { LoginPrompt } from '@/components/login-prompt';
import { Button, Input, Label, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth, useUser } from '@/lib/auth';
import { LOCALES, useI18n } from '@/lib/i18n';
import { formatPhone } from '@/lib/phone';
import type { Locale } from '@/lib/types';
import { compressPhoto, uploadImage } from '@/lib/upload';
import { makeStyles, useColors } from '@/lib/theme';

export default function ProfileScreen() {
  const { user } = useAuth();
  return user ? <MemberProfile /> : <GuestProfile />;
}

function LanguagePicker({ value, onChange }: { value: Locale; onChange: (locale: Locale) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.segment}>
      {LOCALES.map((option) => {
        const selected = value === option.value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[styles.segmentItem, selected && styles.segmentSelected]}>
            <Label style={selected ? styles.segmentTextSelected : undefined}>{option.label}</Label>
          </Pressable>
        );
      })}
    </View>
  );
}

function GuestProfile() {
  const styles = useStyles();
  const { t, locale, setLocale } = useI18n();
  return (
    <LoginPrompt icon="person-circle-outline" title={t('tabs.profile')} body={t('auth.toProfile')}>
      <View style={styles.guestLanguage}>
        <Label variant="label">{t('profile.language')}</Label>
        <LanguagePicker value={locale} onChange={setLocale} />
      </View>
    </LoginPrompt>
  );
}

function MemberProfile() {
  const colors = useColors();
  const styles = useStyles();
  const user = useUser();
  const { updateMe, logOut } = useAuth();
  const { t, setLocale } = useI18n();

  const [name, setName] = useState(user.name ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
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

  const changeLocale = (locale: Locale) =>
    run(async () => {
      setLocale(locale); // instant feedback; updateMe confirms it
      await updateMe({ locale });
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
          {user.avatar_url ? (
            <Image source={{ uri: user.avatar_url }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Ionicons name="person" size={40} color={colors.inkMuted} />
            </View>
          )}
        </Pressable>
        <Button
          variant="link"
          title={uploading ? t('profile.uploading') : t('profile.changePhoto')}
          onPress={changePhoto}
          disabled={uploading}
        />
        <Label variant="subtitle">{user.name || formatPhone(user.phone)}</Label>
        <Label variant="muted">{formatPhone(user.phone)}</Label>
      </View>

      <View>
        <ListRow icon="receipt-outline" title={t('orders.title')} onPress={() => router.push('/orders')} />
        <ListRow icon="bag-handle-outline" title={t('cart.title')} onPress={() => router.push('/cart')} />
        <ListRow icon="pricetags-outline" title={t('profile.myListings')} onPress={() => router.push('/listings')} />
        <ListRow icon="storefront-outline" title={t('myYardSales.title')} onPress={() => router.push('/my-yard-sales')} />
        <ListRow icon="calendar-outline" title={t('rsvps.title')} onPress={() => router.push('/rsvps')} />
        <ListRow icon="grid-outline" title={t('bookings.title')} onPress={() => router.push('/bookings')} />
        <ListRow icon="storefront-outline" title={t('stalls.title')} onPress={() => router.push('/stalls')} />
        <ListRow
          icon="shield-checkmark-outline"
          title={t('verification.title')}
          subtitle={user.roles.includes('verified_seller') ? t('verification.rowVerified') : t('verification.rowHint')}
          onPress={() => router.push('/verification')}
        />
        <ListRow
          icon="storefront"
          title={t('storefront.mine')}
          subtitle={t('storefront.rowHint')}
          onPress={() => router.push('/my-storefront')}
        />
        <ListRow icon="people-outline" title={t('following.title')} onPress={() => router.push('/following')} />
        <ListRow
          icon="megaphone-outline"
          title={t('organizer.title')}
          subtitle={user.roles.includes('organizer') ? t('organizer.rowHint') : t('organizer.rowHintApply')}
          onPress={() => router.push('/organizer')}
        />
        <ListRow icon="heart-outline" title={t('profile.savedItems')} onPress={() => router.push('/saved')} />
        <ListRow icon="card-outline" title={t('profile.payments')} onPress={() => router.push('/payments')} />
        <ListRow icon="cash-outline" title={t('payouts.title')} subtitle={t('payouts.rowHint')} onPress={() => router.push('/payouts')} />
        <ListRow
          icon="notifications-outline"
          title={t('notifications.title')}
          onPress={() => router.push('/notifications')}
        />
        <ListRow icon="ban-outline" title={t('blocked.title')} onPress={() => router.push('/blocked')} />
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

      <Label variant="label">{t('profile.language')}</Label>
      <LanguagePicker value={user.locale} onChange={changeLocale} />

      {error ? <Label variant="error">{error}</Label> : null}

      <View style={styles.spacer} />
      <Button
        variant="secondary"
        title={t('profile.logout')}
        loading={loggingOut}
        onPress={async () => {
          setLoggingOut(true);
          await logOut();
        }}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  header: { alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.md },
  avatar: { width: 96, height: 96, borderRadius: 48 },
  avatarEmpty: { backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  segment: {
    flexDirection: 'row',
    backgroundColor: c.muted,
    borderRadius: Radius.md,
    padding: Spacing.xs,
    gap: Spacing.xs,
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  segmentSelected: { backgroundColor: c.primary },
  segmentTextSelected: { color: c.onPrimary, fontWeight: '600' },
  spacer: { height: Spacing.lg },
  guestLanguage: { alignSelf: 'stretch', gap: Spacing.sm, marginTop: Spacing.lg },
}));
