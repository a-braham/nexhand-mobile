/**
 * Item form (Sell tab and "Edit listing"): camera-first photos, compressed to
 * ~1600 px JPEG before upload (SPEC.md §10), details, location. The sector is derived from
 * the pin by the API (`GET /v1/sectors/locate` shows it before saving).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { Chip, ChipRow, Notice } from '@/components/common';
import { LocationPicker } from '@/components/location-picker';
import { Picker } from '@/components/picker';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { categoryName, childrenOf, locateSector, topLevel, useCategories } from '@/lib/catalog';
import { errorMessage } from '@/lib/errors';
import { formatRwf, parseRwf } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { currentPosition, LocationDeniedError } from '@/lib/location';
import {
  ITEM_CONDITIONS,
  type CreateItem,
  type Item,
  type ItemCondition,
  type LatLng,
  type Sector,
} from '@/lib/types';
import { uploadItemPhoto } from '@/lib/upload';
import { makeStyles, useColors } from '@/lib/theme';

export const MAX_PHOTOS = 10;

type PhotoSlot = {
  key: string;
  /** Preview (local before upload, public URL after). */
  uri: string;
  url?: string;
  width?: number;
  height?: number;
  progress: number;
  failed?: boolean;
  source?: { uri: string; width: number; height: number };
};

export type ItemFormValues = CreateItem;

/** Short version of the prohibited list (SPEC.md §2.2); full list on /prohibited. */
const PROHIBITED_SHORT: MessageKey[] = [
  'prohibited.short.weapons',
  'prohibited.short.drugs',
  'prohibited.short.alcohol',
  'prohibited.short.animals',
  'prohibited.short.counterfeit',
  'prohibited.short.vehicles',
];

let slotSeq = 0;
const nextKey = () => `p${Date.now()}-${slotSeq++}`;

export function ItemForm({
  initial,
  submitLabel,
  locationLocked = false,
  onSubmit,
}: {
  initial?: Item;
  submitLabel: string;
  /** At a yard sale the item's location follows the sale (`409 at_event` on change). */
  locationLocked?: boolean;
  onSubmit: (values: ItemFormValues) => Promise<void>;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t, locale } = useI18n();
  const categories = useCategories();
  const editing = !!initial;

  const initialCategory = categories.data?.find((c) => c.id === initial?.category_id);
  const [photos, setPhotos] = useState<PhotoSlot[]>(
    (initial?.photos ?? []).map((p) => ({
      key: nextKey(),
      uri: p.url,
      url: p.url,
      width: p.width ?? undefined,
      height: p.height ?? undefined,
      progress: 1,
    }))
  );
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [parentId, setParentId] = useState<number | null>(
    initialCategory ? (initialCategory.parent_id ?? initialCategory.id) : null
  );
  const [categoryId, setCategoryId] = useState<number | null>(initial?.category_id ?? null);
  const [condition, setCondition] = useState<ItemCondition | null>(initial?.condition ?? null);
  const [price, setPrice] = useState(initial ? String(initial.price_rwf) : '');
  const [originalPrice, setOriginalPrice] = useState(
    initial?.original_price_rwf != null ? String(initial.original_price_rwf) : ''
  );
  const [negotiable, setNegotiable] = useState(initial?.negotiable ?? false);
  const [quantity, setQuantity] = useState('1');
  const [location, setLocation] = useState<LatLng | null>(initial?.location ?? null);
  const [locationVersion, setLocationVersion] = useState(0);
  // The sector the pin is in, as the API will derive it; `outside` = not in Kigali.
  const [located, setLocated] = useState<
    | { state: 'idle' | 'locating' | 'error' | 'outside' }
    | { state: 'found'; sector: Pick<Sector, 'name' | 'district'> }
  >(initial ? { state: 'found', sector: { name: initial.sector, district: initial.district } } : { state: 'idle' });
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Uploads run one at a time so progress is meaningful on slow connections.
  const queue = useRef<Promise<void>>(Promise.resolve());

  // Look up the sector whenever the pin moves (debounced; stale answers are dropped).
  const lat = location?.lat;
  const lng = location?.lng;
  useEffect(() => {
    if (lat == null || lng == null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLocated({ state: 'locating' });
      locateSector(lat, lng).then(
        (sector) => {
          if (!cancelled) setLocated({ state: 'found', sector });
        },
        (e: unknown) => {
          if (!cancelled) setLocated({ state: isApiError(e, 'outside_service_area') ? 'outside' : 'error' });
        }
      );
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lat, lng]);

  // Categories may load after the item: derive the parent lazily.
  const effectiveParent =
    parentId ??
    (categoryId != null
      ? (categories.data?.find((c) => c.id === categoryId)?.parent_id ?? categoryId)
      : null);
  const subs = effectiveParent != null ? childrenOf(categories.data ?? [], effectiveParent) : [];

  const updateSlot = (key: string, changes: Partial<PhotoSlot>) =>
    setPhotos((list) => list.map((p) => (p.key === key ? { ...p, ...changes } : p)));

  const upload = (slot: PhotoSlot) => {
    if (!slot.source) return;
    const source = slot.source;
    queue.current = queue.current.then(async () => {
      try {
        updateSlot(slot.key, { failed: false, progress: 0 });
        const done = await uploadItemPhoto(source, (progress) => updateSlot(slot.key, { progress }));
        updateSlot(slot.key, { url: done.url, width: done.width, height: done.height, progress: 1 });
      } catch (e) {
        updateSlot(slot.key, { failed: true });
        setPhotoError(errorMessage(t, e));
      }
    });
  };

  const addAssets = (assets: ImagePicker.ImagePickerAsset[]) => {
    const room = MAX_PHOTOS - photos.length;
    const slots: PhotoSlot[] = assets.slice(0, room).map((a) => ({
      key: nextKey(),
      uri: a.uri,
      progress: 0,
      source: { uri: a.uri, width: a.width, height: a.height },
    }));
    setPhotos((list) => [...list, ...slots]);
    slots.forEach(upload);
  };

  const takePhoto = async () => {
    setPhotoError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setPhotoError(t('sell.cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (!result.canceled) addAssets(result.assets);
  };

  const pickPhotos = async () => {
    setPhotoError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPhotoError(t('profile.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
      orderedSelection: true,
      quality: 1,
    });
    if (!result.canceled) addAssets(result.assets);
  };

  const move = (index: number, delta: number) =>
    setPhotos((list) => {
      const next = [...list];
      const target = index + delta;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const useMyLocation = async () => {
    setError(null);
    setLocating(true);
    try {
      const here = await currentPosition();
      setLocation(here);
      setLocationVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof LocationDeniedError ? t('location.denied') : errorMessage(t, e));
    } finally {
      setLocating(false);
    }
  };

  const uploading = photos.some((p) => !p.url && !p.failed);

  const submit = async () => {
    setError(null);
    const priceValue = parseRwf(price);
    const originalValue = originalPrice.trim() ? parseRwf(originalPrice) : null;
    const quantityValue = Number(quantity);
    const problems: string[] = [];
    if (title.trim().length < 3 || title.trim().length > 80) problems.push(t('sell.err.title'));
    if (categoryId == null) problems.push(t('sell.err.category'));
    if (!condition) problems.push(t('sell.err.condition'));
    if (priceValue == null || priceValue > 100_000_000) problems.push(t('sell.err.price'));
    if (originalPrice.trim() && originalValue == null) problems.push(t('sell.err.originalPrice'));
    if (!editing && (!Number.isInteger(quantityValue) || quantityValue < 1 || quantityValue > 999)) {
      problems.push(t('sell.err.quantity'));
    }
    if (!location) problems.push(t('sell.err.location'));
    else if (located.state === 'outside') problems.push(t('sell.outsideKigali'));
    if (uploading) problems.push(t('sell.err.uploading'));
    if (problems.length) {
      setError(problems.join('\n'));
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        category_id: categoryId!,
        condition: condition!,
        price_rwf: priceValue!,
        original_price_rwf: originalValue,
        negotiable,
        quantity: editing ? undefined : quantityValue,
        location: location!,
        photos: photos
          .filter((p) => p.url)
          .map((p) => ({ url: p.url!, width: p.width ?? null, height: p.height ?? null })),
      });
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.form}>
      {/* Photos (`Sell Camera`): cover preview, "{n} of {max}", thumbnails, gallery · shutter. */}
      <View style={styles.camera}>
        <View style={styles.viewfinder}>
          {photos[0] ? (
            <Image source={{ uri: photos[0].uri }} style={styles.photo} contentFit="cover" />
          ) : (
            <Ionicons name="camera-outline" size={56} color={colors.inkMuted} />
          )}
          <View style={styles.counter}>
            <Label style={styles.counterText}>{t('sell.photoCount', { n: photos.length, max: MAX_PHOTOS })}</Label>
          </View>
          <View style={styles.tip}>
            <Ionicons name="bulb-outline" size={16} color={colors.accent} />
            <Label style={styles.tipText}>{t('sell.daylightTip')}</Label>
          </View>
        </View>
        <View style={styles.strip}>
          {photos.map((photo, index) => (
            <View key={photo.key} style={[styles.photoCell, index === 0 && styles.photoCellCover]}>
              <Image source={{ uri: photo.uri }} style={styles.photo} contentFit="cover" />
              {index === 0 ? (
                <View style={styles.cover}>
                  <Label style={styles.coverText}>{t('sell.cover')}</Label>
                </View>
              ) : null}
              {!photo.url ? (
                <View style={styles.photoOverlay}>
                  {photo.failed ? (
                    <Pressable onPress={() => upload(photo)} accessibilityLabel={t('common.retry')}>
                      <Ionicons name="refresh-circle" size={32} color={colors.onPrimary} />
                    </Pressable>
                  ) : (
                    <Label style={styles.progress}>{Math.round(photo.progress * 100)}%</Label>
                  )}
                </View>
              ) : null}
              <View style={styles.photoActions}>
                <PhotoAction icon="chevron-back" label={t('sell.moveLeft')} onPress={() => move(index, -1)} />
                <PhotoAction
                  icon="trash-outline"
                  label={t('sell.removePhoto')}
                  onPress={() => setPhotos((list) => list.filter((p) => p.key !== photo.key))}
                />
                <PhotoAction icon="chevron-forward" label={t('sell.moveRight')} onPress={() => move(index, 1)} />
              </View>
            </View>
          ))}
          {photos.length < MAX_PHOTOS ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('sell.choosePhotos')}
              onPress={pickPhotos}
              style={styles.addTile}>
              <Ionicons name="add" size={26} color={colors.inkMuted} />
            </Pressable>
          ) : null}
        </View>
        {photos.length < MAX_PHOTOS ? (
          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('sell.choosePhotos')}
              onPress={pickPhotos}
              style={styles.galleryButton}>
              <Ionicons name="images-outline" size={24} color={colors.ink} />
            </Pressable>
            {Platform.OS !== 'web' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('sell.takePhoto')}
                onPress={takePhoto}
                style={styles.shutter}>
                <View style={styles.shutterInner} />
              </Pressable>
            ) : (
              <Button title={t('sell.choosePhotos')} onPress={pickPhotos} />
            )}
            <View style={styles.galleryButton} />
          </View>
        ) : null}
      </View>
      <Label variant="muted">{t('sell.photosHint')}</Label>
      {photoError ? <Label variant="error">{photoError}</Label> : null}

      {/* Details */}
      <Label variant="label">{t('sell.title')}</Label>
      <Input value={title} onChangeText={setTitle} placeholder={t('sell.titlePlaceholder')} maxLength={80} />
      <Label variant="label">{t('sell.description')}</Label>
      <Input
        value={description}
        onChangeText={setDescription}
        placeholder={t('sell.descriptionPlaceholder')}
        maxLength={4000}
        multiline
        style={styles.multiline}
      />

      <Label variant="label">{t('sell.category')}</Label>
      <Picker
        label={t('sell.category')}
        placeholder={t('sell.chooseCategory')}
        value={effectiveParent}
        options={topLevel(categories.data ?? []).map((c) => ({ value: c.id, label: categoryName(c, locale) }))}
        onChange={(id) => {
          setParentId(id);
          setCategoryId(id);
        }}
      />
      {subs.length > 0 ? (
        <ChipRow>
          {subs.map((s) => (
            <Chip
              key={s.id}
              label={categoryName(s, locale)}
              selected={categoryId === s.id}
              onPress={() => setCategoryId(categoryId === s.id ? effectiveParent : s.id)}
            />
          ))}
        </ChipRow>
      ) : null}

      <Label variant="label">{t('sell.condition')}</Label>
      <ChipRow>
        {ITEM_CONDITIONS.map((c) => (
          <Chip key={c} label={t(`condition.${c}`)} selected={condition === c} onPress={() => setCondition(c)} />
        ))}
      </ChipRow>
      {condition === 'fair' ? <Label variant="muted">{t('sell.fairHint')}</Label> : null}

      <Label variant="label">{t('sell.price')}</Label>
      <Input value={price} onChangeText={setPrice} placeholder="25000" keyboardType="number-pad" />
      {parseRwf(price) != null ? <Label variant="muted">{formatRwf(parseRwf(price)!)}</Label> : null}
      <Label variant="label">{t('sell.originalPrice')}</Label>
      <Input
        value={originalPrice}
        onChangeText={setOriginalPrice}
        placeholder={t('common.optional')}
        keyboardType="number-pad"
      />
      <View style={styles.switchRow}>
        <Label>{t('sell.negotiable')}</Label>
        <Switch value={negotiable} onValueChange={setNegotiable} trackColor={{ true: colors.primary }} />
      </View>
      {!editing ? (
        <>
          <Label variant="label">{t('sell.quantity')}</Label>
          <Input value={quantity} onChangeText={setQuantity} keyboardType="number-pad" maxLength={3} />
        </>
      ) : null}

      {/* Location */}
      <Label variant="label">{t('sell.location')}</Label>
      {locationLocked ? (
        <Notice tone="info">
          <Label>{t('error.at_event')}</Label>
        </Notice>
      ) : (
        <>
          <Label variant="muted">{t('sell.locationHint')}</Label>
          <Button
            variant="secondary"
            title={locating ? t('location.locating') : t('sell.useMyLocation')}
            onPress={useMyLocation}
            loading={locating}
          />
          <LocationPicker key={locationVersion} value={location} onChange={setLocation} />
          {location ? <LocatedSector located={located} /> : null}
        </>
      )}

      {/* Prohibited items */}
      <Notice tone="warning">
        <Label style={styles.bold}>{t('prohibited.shortTitle')}</Label>
        <Label>{PROHIBITED_SHORT.map((key) => t(key)).join(' · ')}</Label>
        <Pressable onPress={() => router.push('/prohibited')} accessibilityRole="link">
          <Label style={styles.link}>{t('prohibited.seeAll')}</Label>
        </Pressable>
      </Notice>

      {error ? <Label variant="error">{error}</Label> : null}
      <Button title={submitLabel} onPress={submit} loading={saving} disabled={uploading} />
      {uploading ? <Label variant="muted">{t('sell.waitUploads')}</Label> : null}
    </View>
  );
}

function LocatedSector({
  located,
}: {
  located: { state: 'idle' | 'locating' | 'error' | 'outside' } | { state: 'found'; sector: Pick<Sector, 'name' | 'district'> };
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  switch (located.state) {
    case 'found':
      return (
        <View style={styles.sector} accessibilityLiveRegion="polite">
          <Ionicons name="location" size={18} color={colors.primary} />
          <View style={styles.fill}>
            <Label style={styles.bold}>
              {t('sell.sectorFound', { sector: located.sector.name, district: located.sector.district })}
            </Label>
            <Label variant="muted">{t('sell.locationSet')}</Label>
          </View>
        </View>
      );
    case 'outside':
      return (
        <Notice tone="danger">
          <Label>{t('sell.outsideKigali')}</Label>
        </Notice>
      );
    case 'locating':
      return <Label variant="muted">{t('sell.locatingSector')}</Label>;
    case 'error':
      return <Label variant="muted">{t('sell.sectorUnknown')}</Label>;
    default:
      return null;
  }
}

function PhotoAction({
  icon,
  label,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward' | 'trash-outline';
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}>
      <Ionicons name={icon} size={18} color={colors.onPrimary} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  form: { gap: Spacing.sm },
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  bold: { fontWeight: '600' },
  sector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: c.primarySoft,
  },
  link: { color: c.primary, fontWeight: '600' },
  multiline: { minHeight: 110, textAlignVertical: 'top', paddingTop: Spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  camera: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: Spacing.sm,
    gap: Spacing.sm,
  },
  viewfinder: {
    aspectRatio: 1,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: c.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    position: 'absolute',
    top: Spacing.sm,
    alignSelf: 'center',
    backgroundColor: c.overlay,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  counterText: { color: c.onPrimary, fontWeight: '700', fontSize: 14 },
  tip: {
    position: 'absolute',
    bottom: Spacing.sm,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '92%',
    backgroundColor: c.overlay,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tipText: { color: c.onPrimary, fontWeight: '600', fontSize: 14, flexShrink: 1 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  photoCell: { width: 72, height: 72, borderRadius: Radius.md, overflow: 'hidden' },
  photoCellCover: { borderWidth: 2, borderColor: c.accent },
  addTile: {
    width: 72,
    height: 72,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md },
  galleryButton: { width: 52, height: 52, borderRadius: Radius.md, backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.primary },
  photo: { width: '100%', height: '100%', backgroundColor: c.muted },
  cover: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: c.primary,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
  },
  coverText: { color: c.onPrimary, fontSize: 11, fontWeight: '700' },
  photoOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { color: c.onPrimary, fontWeight: '700' },
  photoActions: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 2,
    backgroundColor: c.overlay,
  },
}));
