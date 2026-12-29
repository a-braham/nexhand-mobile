import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { ErrorView, LoadingView, Notice } from '@/components/common';
import { Picker } from '@/components/picker';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useSectors } from '@/lib/catalog';
import { confirm } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { marketErrorMessage, slugify, slugProblem, storefrontsApi } from '@/lib/markets';
import { useRealtimeEvent } from '@/lib/realtime';
import type { MyStorefront } from '@/lib/types';
import { compressPhoto, uploadImage } from '@/lib/upload';
import { makeStyles, useColors } from '@/lib/theme';

const NAME_MAX = 60;
const BIO_MAX = 1000;

/**
 * Profile → My storefront (API-M5.md §2, `GET / PUT / DELETE /v1/me/storefront`): whether I can have
 * one (verified, or a live stall), the address (slug), name, bio, sector and banner (upload purpose
 * `storefront_banner`). Saving a closed storefront reopens it; Close hides it and keeps the address.
 * A storefront taken down by Nexhand shows the reason and can't be edited.
 */
export default function MyStorefrontScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const sectors = useSectors();
  const [state, setState] = useState<MyStorefront | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [sectorId, setSectorId] = useState<number | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const apply = useCallback((next: MyStorefront) => {
    setState(next);
    const store = next.storefront;
    if (store) {
      setSlug(store.slug);
      setSlugTouched(true);
      setName(store.name);
      setBio(store.bio ?? '');
      setSectorId(store.sector?.id ?? null);
      setBanner(store.banner_url ?? null);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await storefrontsApi.mine());
      setLoadError(null);
    } catch (e) {
      setLoadError(marketErrorMessage(t, e));
    }
  }, [apply, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useRealtimeEvent((e) => {
    if (
      e.type === 'notification.new' &&
      (e.notification.kind.startsWith('storefront.') || e.notification.kind.startsWith('verification.'))
    ) {
      load();
    }
  });

  if (!state) return loadError ? <ErrorView message={loadError} onRetry={load} /> : <LoadingView />;

  const store = state.storefront;
  const removed = !!state.removed_reason;

  const pickBanner = async () => {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [3, 1],
      quality: 1,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const small = await compressPhoto(asset.uri, asset.width, asset.height);
      setBanner(await uploadImage(small.uri, 'storefront_banner', 'image/jpeg'));
      setSaved(false);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setUploading(false);
    }
  };

  const cleanSlug = slug.trim().toLowerCase();
  const problems: string[] = [];
  if (slugProblem(cleanSlug)) problems.push(t('storefront.err.slug'));
  if (name.trim().length < 2 || name.trim().length > NAME_MAX) problems.push(t('storefront.err.name', { max: NAME_MAX }));
  if (bio.trim().length > BIO_MAX) problems.push(t('storefront.err.bio', { max: BIO_MAX }));

  const save = async () => {
    if (problems.length) {
      setError(problems.join('\n'));
      return;
    }
    setSaving('save');
    setError(null);
    try {
      apply(
        await storefrontsApi.save({
          slug: cleanSlug,
          name: name.trim(),
          bio: bio.trim(),
          banner_url: banner,
          sector_id: sectorId,
        })
      );
      setSaved(true);
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setSaving(null);
    }
  };

  const close = async () => {
    const ok = await confirm(t('storefront.closeTitle'), t('storefront.closeBody'), {
      ok: t('storefront.close'),
      cancel: t('common.back'),
      destructive: true,
    });
    if (!ok) return;
    setSaving('close');
    setError(null);
    try {
      await storefrontsApi.close();
      await load();
    } catch (e) {
      setError(marketErrorMessage(t, e));
    } finally {
      setSaving(null);
    }
  };

  const sectorOptions = (sectors.data ?? []).map((s) => ({ value: s.id, label: s.name, group: s.district }));

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      {/* Where it stands. */}
      {removed ? (
        <Notice tone="danger">
          <Label variant="subtitle">{t('storefront.removedTitle')}</Label>
          <Label>{state.removed_reason}</Label>
          <Label>{t('storefront.removedBody')}</Label>
        </Notice>
      ) : !state.eligible ? (
        <Notice tone="warning">
          <Label variant="subtitle">{store ? t('storefront.hiddenTitle') : t('storefront.notEligibleTitle')}</Label>
          <Label>{store ? t('storefront.hiddenBody') : t('storefront.notEligibleBody')}</Label>
          <Button title={t('verification.title')} onPress={() => router.push('/verification')} />
          <Button
            variant="link"
            title={t('markets.title')}
            onPress={() => router.push({ pathname: '/yard-sales', params: { type: 'market' } })}
          />
        </Notice>
      ) : store && state.closed ? (
        <Notice tone="info">
          <Label variant="subtitle">{t('storefront.closedTitle')}</Label>
          <Label>{t('storefront.closedBody')}</Label>
        </Notice>
      ) : store?.public ? (
        <Notice tone="success">
          <Label style={styles.bold}>{t('storefront.publicTitle')}</Label>
          <Label variant="muted">{`nexhand://s/${store.slug}`}</Label>
          <Button
            variant="secondary"
            title={t('storefront.view')}
            onPress={() => router.push({ pathname: '/s/[slug]', params: { slug: store.slug } })}
          />
        </Notice>
      ) : (
        <Notice tone="info">
          <Label>{state.verified ? t('storefront.introVerified') : t('storefront.introStall')}</Label>
        </Notice>
      )}

      {!removed && (state.eligible || store) ? (
        <>
          <Label variant="label">{t('storefront.banner')}</Label>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('storefront.changeBanner')}
            onPress={pickBanner}
            disabled={uploading}
            style={({ pressed }) => [pressed && styles.pressed]}>
            {banner ? (
              <Image source={{ uri: banner }} style={styles.banner} contentFit="cover" />
            ) : (
              <View style={[styles.banner, styles.bannerEmpty]}>
                <Ionicons name="image-outline" size={28} color={colors.inkMuted} />
                <Label variant="muted">{t('storefront.addBanner')}</Label>
              </View>
            )}
            {uploading ? <ActivityIndicator color={colors.primary} style={styles.uploading} /> : null}
          </Pressable>
          {banner ? (
            <Button
              variant="link"
              title={t('storefront.removeBanner')}
              onPress={() => {
                setBanner(null);
                setSaved(false);
              }}
            />
          ) : null}

          <Label variant="label">{t('storefront.name')}</Label>
          <Input
            value={name}
            onChangeText={(value) => {
              setName(value);
              setSaved(false);
              if (!slugTouched) setSlug(slugify(value));
            }}
            maxLength={NAME_MAX}
            placeholder={t('storefront.namePlaceholder')}
          />

          <Label variant="label">{t('storefront.slug')}</Label>
          <Input
            value={slug}
            onChangeText={(value) => {
              setSlug(value.toLowerCase().replace(/\s+/g, '-'));
              setSlugTouched(true);
              setSaved(false);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            placeholder="my-shop"
          />
          <Label variant="muted" style={styles.small}>
            {t('storefront.slugHint', { link: `nexhand://s/${cleanSlug || '…'}` })}
          </Label>

          <Label variant="label">
            {t('storefront.bio')} ({t('common.optional')})
          </Label>
          <Input
            value={bio}
            onChangeText={(value) => {
              setBio(value);
              setSaved(false);
            }}
            maxLength={BIO_MAX}
            multiline
            placeholder={t('storefront.bioPlaceholder')}
            style={styles.multiline}
          />

          <Picker
            label={t('storefront.sector')}
            placeholder={t('storefront.sectorPlaceholder')}
            value={sectorId}
            options={sectorOptions}
            onChange={(value) => {
              setSectorId(value);
              setSaved(false);
            }}
            allowClear
          />

          {error ? <Label variant="error">{error}</Label> : null}
          <Button
            title={saved ? t('profile.saved') : store ? (state.closed ? t('storefront.reopen') : t('profile.save')) : t('storefront.open')}
            onPress={save}
            loading={saving === 'save'}
            disabled={uploading || !state.eligible}
          />
          {store && !state.closed ? (
            <Button variant="link" title={t('storefront.close')} onPress={close} loading={saving === 'close'} />
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xl },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  pressed: { opacity: 0.7 },
  banner: { width: '100%', aspectRatio: 3, borderRadius: Radius.md, backgroundColor: c.muted },
  bannerEmpty: { alignItems: 'center', justifyContent: 'center', gap: Spacing.xs },
  uploading: { position: 'absolute', alignSelf: 'center', top: '40%' },
  multiline: { minHeight: 120, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
