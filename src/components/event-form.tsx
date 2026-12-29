/**
 * Yard sale form (create and edit, API-M3.md): title, description, cover photo (upload purpose
 * `event_cover`), the private address and pin, and the schedule (1–3 sessions, Kigali time).
 * Once a published sale has started, the place and schedule can't change (`lockPlace`).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Notice } from '@/components/common';
import { LocationPicker } from '@/components/location-picker';
import { ScheduleEditor } from '@/components/schedule-editor';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { locateSector, usePricing } from '@/lib/catalog';
import { errorMessage } from '@/lib/errors';
import { buildSchedule, eventErrorMessage, isoToKigaliInputs, kigaliDateFromToday, type SessionDraft } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { currentPosition, LocationDeniedError } from '@/lib/location';
import type { EventSession, LatLng, SaleEvent, Sector } from '@/lib/types';
import { compressPhoto, uploadImage } from '@/lib/upload';
import { makeStyles, useColors } from '@/lib/theme';

export type EventFormValues = {
  title: string;
  description: string;
  cover_url: string | null;
  address: string;
  location: LatLng;
  schedule: EventSession[];
};

const DEFAULT_MAX_DAYS = 3;

function initialRows(initial?: SaleEvent): SessionDraft[] {
  if (!initial?.schedule.length) {
    // Saturday-ish default: the next day, 08:00–17:00.
    return [{ date: kigaliDateFromToday(1), start: '08:00', end: '17:00' }];
  }
  return initial.schedule.map((s) => {
    const start = isoToKigaliInputs(s.starts_at);
    return { date: start.date, start: start.time, end: isoToKigaliInputs(s.ends_at).time };
  });
}

export function EventForm({
  initial,
  lockPlace = false,
  submitLabel,
  footer,
  onSubmit,
}: {
  initial?: SaleEvent;
  lockPlace?: boolean;
  submitLabel: string;
  footer?: ReactNode;
  onSubmit: (values: EventFormValues) => Promise<void>;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const pricing = usePricing();
  const maxDays = pricing.data?.yard_sale.max_days ?? DEFAULT_MAX_DAYS;

  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [cover, setCover] = useState<string | null>(initial?.cover_url ?? null);
  const [coverPreview, setCoverPreview] = useState<string | null>(initial?.cover_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [address, setAddress] = useState(initial?.address ?? '');
  const [location, setLocation] = useState<LatLng | null>(initial?.location ?? null);
  const [locationVersion, setLocationVersion] = useState(0);
  const [located, setLocated] = useState<
    { state: 'idle' | 'locating' | 'error' | 'outside' } | { state: 'found'; sector: Pick<Sector, 'name' | 'district'> }
  >(initial ? { state: 'found', sector: { name: initial.sector, district: initial.district } } : { state: 'idle' });
  const [locating, setLocating] = useState(false);
  const [rows, setRows] = useState<SessionDraft[]>(() => initialRows(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The sector the pin is in (what the public page shows).
  const lat = location?.lat;
  const lng = location?.lng;
  useEffect(() => {
    if (lat == null || lng == null || lockPlace) return;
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
  }, [lat, lng, lockPlace]);

  const upload = async (asset: ImagePicker.ImagePickerAsset) => {
    setUploading(true);
    setError(null);
    setCoverPreview(asset.uri);
    try {
      const photo = await compressPhoto(asset.uri, asset.width, asset.height);
      setCover(await uploadImage(photo.uri, 'event_cover', 'image/jpeg'));
    } catch (e) {
      setCoverPreview(cover);
      setError(errorMessage(t, e));
    } finally {
      setUploading(false);
    }
  };

  const pickCover = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('profile.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!result.canceled) await upload(result.assets[0]);
  };

  const takeCover = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError(t('sell.cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (!result.canceled) await upload(result.assets[0]);
  };

  const useMyLocation = async () => {
    setError(null);
    setLocating(true);
    try {
      setLocation(await currentPosition());
      setLocationVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof LocationDeniedError ? t('location.denied') : errorMessage(t, e));
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    setError(null);
    const problems: string[] = [];
    if (title.trim().length < 3 || title.trim().length > 80) problems.push(t('sell.err.title'));
    if (description.trim().length > 2000) problems.push(t('yardSale.form.err.description'));
    if (!address.trim()) problems.push(t('yardSale.form.err.address'));
    if (!location) problems.push(t('yardSale.form.err.location'));
    else if (located.state === 'outside') problems.push(t('sell.outsideKigali'));
    const { sessions, problems: scheduleProblems } = buildSchedule(t, rows, maxDays);
    if (!lockPlace) problems.push(...scheduleProblems);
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
        cover_url: cover,
        address: address.trim(),
        location: location!,
        schedule: lockPlace && initial ? initial.schedule : sessions,
      });
    } catch (e) {
      setError(eventErrorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.form}>
      <Label style={styles.field}>{t('sell.title')}</Label>
      <Input value={title} onChangeText={setTitle} placeholder={t('yardSale.form.titlePlaceholder')} maxLength={80} />

      {/* Cover: tap to choose; camera button on phones. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cover ? t('yardSale.form.changeCover') : t('yardSale.form.chooseCover')}
        onPress={pickCover}
        disabled={uploading}
        style={[styles.cover, !coverPreview && styles.noCover]}>
        {coverPreview ? (
          <Image source={{ uri: coverPreview }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <>
            <Ionicons name="image-outline" size={28} color={colors.inkMuted} />
            <Label variant="small">{t('yardSale.form.coverHint')}</Label>
          </>
        )}
        <View style={styles.coverTag}>
          <Ionicons name="camera-outline" size={14} color={colors.onPrimary} />
          <Label style={styles.coverTagText}>{t('yardSale.form.cover')}</Label>
        </View>
        {uploading ? (
          <View style={styles.coverBusy}>
            <ActivityIndicator color={colors.onPrimary} />
          </View>
        ) : null}
      </Pressable>
      {Platform.OS !== 'web' ? (
        <Button variant="link" icon="camera-outline" title={t('sell.takePhoto')} onPress={takeCover} disabled={uploading} />
      ) : null}

      <Label style={styles.field}>{t('sell.description')}</Label>
      <Input
        value={description}
        onChangeText={setDescription}
        placeholder={t('yardSale.form.descriptionPlaceholder')}
        multiline
        maxLength={2000}
        style={styles.multiline}
      />

      {/* Place */}
      <Label style={styles.field}>{t('yardSale.form.address')}</Label>
      {lockPlace ? (
        <Notice tone="info">
          <Label>{t('yardSale.form.placeLocked')}</Label>
        </Notice>
      ) : null}
      <View style={styles.addressRow}>
        <Ionicons name="lock-closed-outline" size={18} color={colors.inkMuted} />
        <Input
          value={address}
          onChangeText={setAddress}
          placeholder={t('yardSale.form.addressPlaceholder')}
          editable={!lockPlace}
          maxLength={300}
          style={styles.addressInput}
          accessibilityLabel={t('yardSale.form.address')}
        />
      </View>
      <View style={styles.hiddenNote}>
        <Ionicons name="lock-closed-outline" size={14} color={colors.inkMuted} />
        <Label variant="small" style={styles.fill}>
          {t('yardSale.form.addressHint')}
        </Label>
      </View>
      {!lockPlace ? (
        <>
          <Button
            variant="secondary"
            title={locating ? t('location.locating') : t('sell.useMyLocation')}
            onPress={useMyLocation}
            loading={locating}
          />
          <LocationPicker key={locationVersion} value={location} onChange={setLocation} />
          {location ? (
            <Label variant={located.state === 'outside' || located.state === 'error' ? 'error' : 'muted'}>
              {located.state === 'found'
                ? t('sell.sectorFound', { sector: located.sector.name, district: located.sector.district })
                : located.state === 'outside'
                  ? t('sell.outsideKigali')
                  : located.state === 'locating'
                    ? t('location.locating')
                    : located.state === 'error'
                      ? t('common.error')
                      : ''}
            </Label>
          ) : null}
        </>
      ) : null}

      {/* Schedule */}
      <Label variant="label">{t('yardSale.form.sessions', { max: maxDays })}</Label>
      <ScheduleEditor value={rows} onChange={setRows} disabled={lockPlace} />

      {error ? <Label variant="error">{error}</Label> : null}
      {footer}
      <Button title={submitLabel} onPress={submit} loading={saving} disabled={uploading} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  form: { gap: Spacing.sm },
  cover: { width: '100%', aspectRatio: 2.6, borderRadius: Radius.lg, backgroundColor: c.muted, overflow: 'hidden' },
  noCover: { alignItems: 'center', justifyContent: 'center', gap: 4, padding: Spacing.md },
  coverTag: {
    position: 'absolute',
    left: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: c.overlay,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  coverTagText: { color: c.onPrimary, fontSize: 13, fontWeight: '700' },
  field: { fontSize: 14, fontWeight: '700', color: c.inkMuted, marginTop: Spacing.xs },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingLeft: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  addressInput: { flex: 1, borderWidth: 0, paddingLeft: 0 },
  hiddenNote: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coverBusy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: c.overlay,
  },
  row: { flexDirection: 'row', gap: Spacing.sm },
  fill: { flex: 1 },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.sm },
}));
