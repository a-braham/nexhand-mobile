/**
 * Item form (Sell tab and "Edit listing"): camera-first photos, compressed to
 * ~1600 px JPEG before upload (SPEC.md §10), details, location + sector.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { Chip, ChipRow, Notice } from '@/components/common';
import { LocationPicker } from '@/components/location-picker';
import { Picker } from '@/components/picker';
import { Button, Input, Label } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { categoryName, childrenOf, topLevel, useCategories, useSectors } from '@/lib/catalog';
import { errorMessage } from '@/lib/errors';
import { formatRwf, parseRwf } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { currentPosition, isInKigali, LocationDeniedError } from '@/lib/location';
import { ITEM_CONDITIONS, type CreateItem, type Item, type ItemCondition, type LatLng } from '@/lib/types';
import { uploadItemPhoto } from '@/lib/upload';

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
  onSubmit,
}: {
  initial?: Item;
  submitLabel: string;
  onSubmit: (values: ItemFormValues) => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const categories = useCategories();
  const sectors = useSectors();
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
  const [sectorId, setSectorId] = useState<number | null>(initial?.sector_id ?? null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Uploads run one at a time so progress is meaningful on slow connections.
  const queue = useRef<Promise<void>>(Promise.resolve());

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
      if (!isInKigali(here)) setError(t('sell.outsideKigali'));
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
    else if (!isInKigali(location)) problems.push(t('sell.outsideKigali'));
    if (sectorId == null) problems.push(t('sell.err.sector'));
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
        sector_id: sectorId!,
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
      {/* Photos */}
      <Label variant="label">{t('sell.photos', { count: photos.length, max: MAX_PHOTOS })}</Label>
      {photos.length > 0 ? (
        <View style={styles.photoGrid}>
          {photos.map((photo, index) => (
            <View key={photo.key} style={styles.photoCell}>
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
                      <Ionicons name="refresh-circle" size={32} color={Colors.white} />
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
        </View>
      ) : null}
      {photos.length < MAX_PHOTOS ? (
        <View style={styles.row}>
          {Platform.OS !== 'web' ? (
            <View style={styles.fill}>
              <Button title={t('sell.takePhoto')} onPress={takePhoto} />
            </View>
          ) : null}
          <View style={styles.fill}>
            <Button
              variant={Platform.OS === 'web' ? 'primary' : 'secondary'}
              title={t('sell.choosePhotos')}
              onPress={pickPhotos}
            />
          </View>
        </View>
      ) : null}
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
        <Switch value={negotiable} onValueChange={setNegotiable} trackColor={{ true: Colors.brand }} />
      </View>
      {!editing ? (
        <>
          <Label variant="label">{t('sell.quantity')}</Label>
          <Input value={quantity} onChangeText={setQuantity} keyboardType="number-pad" maxLength={3} />
        </>
      ) : null}

      {/* Location */}
      <Label variant="label">{t('sell.location')}</Label>
      <Label variant="muted">{t('sell.locationHint')}</Label>
      <Button
        variant="secondary"
        title={locating ? t('location.locating') : t('sell.useMyLocation')}
        onPress={useMyLocation}
        loading={locating}
      />
      <LocationPicker key={locationVersion} value={location} onChange={setLocation} />
      {location ? (
        <Label variant="muted">
          {isInKigali(location) ? t('sell.locationSet') : t('sell.outsideKigali')}
        </Label>
      ) : null}
      <Label variant="label">{t('sell.sector')}</Label>
      <Picker
        label={t('sell.sector')}
        placeholder={t('sell.chooseSector')}
        value={sectorId}
        options={(sectors.data ?? []).map((s) => ({ value: s.id, label: s.name, group: s.district }))}
        onChange={setSectorId}
      />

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

function PhotoAction({
  icon,
  label,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward' | 'trash-outline';
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}>
      <Ionicons name={icon} size={18} color={Colors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.sm },
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  bold: { fontWeight: '600' },
  link: { color: Colors.brand, fontWeight: '600' },
  multiline: { minHeight: 110, textAlignVertical: 'top', paddingTop: Spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  photoCell: { width: 104, height: 104, borderRadius: Radius.sm, overflow: 'hidden' },
  photo: { width: '100%', height: '100%', backgroundColor: Colors.surface },
  cover: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: Colors.brand,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
  },
  coverText: { color: Colors.white, fontSize: 11, fontWeight: '700' },
  photoOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { color: Colors.white, fontWeight: '700' },
  photoActions: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 3,
    backgroundColor: Colors.overlay,
  },
});
