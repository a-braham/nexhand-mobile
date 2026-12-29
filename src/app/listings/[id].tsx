import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, ChipRow, ErrorView, ItemStatusBadge, LoadingView, Notice } from '@/components/common';
import { Button, Input, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { isApiError } from '@/lib/api';
import { usePricing } from '@/lib/catalog';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { isEditable, listings } from '@/lib/listings';
import type { Item, ListingQuote, ListingResult } from '@/lib/types';
import { makeStyles } from '@/lib/theme';

/** One of my listings: status, fee quote and the actions its status allows (API-M1.md, item lifecycle). */
export default function ListingScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const pricing = usePricing();
  const [item, setItem] = useState<Item | null>(null);
  const [quote, setQuote] = useState<ListingQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ message: string; code?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stock, setStock] = useState('');

  const load = useCallback(async () => {
    try {
      const next = await listings.get(id);
      setItem(next);
      setStock(String(next.quantity_available));
      setError(null);
      if (next.status === 'draft' || next.status === 'expired') {
        setQuote(await listings.quote(id).catch(() => null));
      } else {
        setQuote(null);
      }
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [id, t]);

  // Reload when coming back from edit / payment.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (!item) return error ? <ErrorView message={error} onRetry={load} /> : <LoadingView />;

  const run = async (name: string, task: () => Promise<void>) => {
    setBusy(name);
    setActionError(null);
    try {
      await task();
    } catch (e) {
      setActionError({ message: errorMessage(t, e), code: isApiError(e) ? e.code : undefined });
    } finally {
      setBusy(null);
    }
  };

  /** Publish / renew / boost / upgrade all return a ListingResult. */
  const handleResult = async (result: ListingResult) => {
    setItem(result.item);
    if (result.payment) {
      router.push({ pathname: '/payment/[id]', params: { id: result.payment.id } });
      return;
    }
    if (result.item.status === 'active') notify(t('listing.liveTitle'), t('listing.liveBody'));
    await load();
  };

  const publish = () => run('publish', async () => handleResult(await listings.publish(item.id)));
  const renew = () => run('renew', async () => handleResult(await listings.renew(item.id)));
  const boost = (days: number) => run(`boost-${days}`, async () => handleResult(await listings.boost(item.id, days)));
  const markSold = () =>
    run('sold', async () => {
      const ok = await confirm(t('listing.markSold'), t('listing.markSoldConfirm'), {
        ok: t('listing.markSold'),
        cancel: t('common.cancel'),
      });
      if (!ok) return;
      setItem(await listings.markSold(item.id));
    });
  const saveStock = () =>
    run('stock', async () => {
      const n = Number(stock);
      if (!Number.isInteger(n) || n < 0 || n > 999) throw new Error(t('sell.err.quantity'));
      setItem(await listings.setStock(item.id, n, Math.max(n, item.quantity_total)));
    });
  const remove = () =>
    run('delete', async () => {
      const draft = item.status === 'draft';
      const ok = await confirm(
        draft ? t('listing.deleteDraft') : t('listing.archive'),
        draft ? t('listing.deleteConfirm') : t('listing.archiveConfirm'),
        { ok: draft ? t('listing.deleteDraft') : t('listing.archive'), cancel: t('common.cancel'), destructive: true }
      );
      if (!ok) return;
      await listings.remove(item.id);
      router.back();
    });

  const status = item.status;
  const fee = quote
    ? quote.fee_rwf > 0
      ? t('listing.fee', { amount: formatRwf(quote.fee_rwf), days: quote.period_days })
      : quote.covered_by === 'free_quota'
        ? t('listing.freeQuota', { left: quote.free_listings_left, days: quote.period_days })
        : t('listing.freeBand', { days: quote.period_days })
    : null;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        {item.photos[0] ? (
          <Image source={{ uri: item.photos[0].url }} style={styles.photo} contentFit="cover" />
        ) : (
          <View style={[styles.photo, styles.noPhoto]} />
        )}
        <View style={styles.fill}>
          <Label variant="subtitle" numberOfLines={2}>
            {item.title}
          </Label>
          <Label>{formatRwf(item.price_rwf)}</Label>
          <ItemStatusBadge status={status} />
        </View>
      </View>

      {item.active_until && (status === 'active' || status === 'expired') ? (
        <Label variant="muted">
          {t(status === 'active' ? 'listing.activeUntil' : 'listing.expiredOn', {
            date: formatDate(item.active_until, locale),
          })}
        </Label>
      ) : null}
      {item.boosted_until && new Date(item.boosted_until) > new Date() ? (
        <Label variant="muted">{t('listing.boostedUntil', { date: formatDate(item.boosted_until, locale) })}</Label>
      ) : null}
      {status === 'active' ? (
        <Label variant="muted">
          {t('listing.stockLine', { available: item.quantity_available, total: item.quantity_total })}
        </Label>
      ) : null}

      {status === 'in_review' ? (
        <Notice tone="info">
          <Label>{t('listing.inReview')}</Label>
        </Notice>
      ) : null}
      {status === 'removed' ? (
        <Notice tone="danger">
          <Label>{t('listing.removed', { reason: item.removed_reason ?? '—' })}</Label>
        </Notice>
      ) : null}
      {status === 'draft' && item.photos.length === 0 ? (
        <Notice tone="warning">
          <Label>{t('error.photos_required')}</Label>
        </Notice>
      ) : null}

      {item.event && (item.event.type === 'market' || item.covered_by === 'stall_subscription') ? (
        <Notice tone="info">
          <Label style={styles.bold}>{t('listing.atStall', { title: item.event.title })}</Label>
          <Label>{item.covered_by === 'stall_subscription' ? t('listing.atStallCovered') : t('listing.atStallHint')}</Label>
          <Button
            variant="link"
            title={t('listing.openMarket')}
            onPress={() => router.push({ pathname: '/market/[id]', params: { id: item.event!.id } })}
          />
        </Notice>
      ) : item.event && (item.event.type === 'pop_up' || item.covered_by === 'table_booking') ? (
        <Notice tone="info">
          <Label style={styles.bold}>{t('listing.atPopUp', { title: item.event.title })}</Label>
          <Label>{t('listing.atPopUpHint')}</Label>
          <Button
            variant="link"
            title={t('listing.openPopUp')}
            onPress={() => router.push({ pathname: '/pop-up/[id]', params: { id: item.event!.id } })}
          />
        </Notice>
      ) : item.event ? (
        <Notice tone="info">
          <Label style={styles.bold}>{t('listing.atYardSale', { title: item.event.title })}</Label>
          <Label>{t('listing.atYardSaleHint')}</Label>
          <Button
            variant="link"
            title={t('listing.openYardSale')}
            onPress={() => router.push({ pathname: '/my-yard-sales/[id]', params: { id: item.event!.id } })}
          />
        </Notice>
      ) : null}
      {item.covered_by === 'yard_sale_pass' && status === 'active' ? (
        <Label variant="muted">{t('listing.coveredByPass')}</Label>
      ) : null}
      {item.covered_by === 'leftover_grace' && status === 'active' ? (
        <Label variant="muted">{t('listing.leftoverGrace')}</Label>
      ) : null}

      {fee && !item.event ? (
        <Notice tone="info">
          <Label style={styles.bold}>{status === 'expired' ? t('listing.renewalQuote') : t('listing.quote')}</Label>
          <Label>{fee}</Label>
        </Notice>
      ) : null}

      {actionError ? (
        <Notice tone="danger">
          <Label>{actionError.message}</Label>
          {actionError.code === 'profile_incomplete' ? (
            <Button variant="link" title={t('listing.goToProfile')} onPress={() => router.navigate('/profile')} />
          ) : null}
          {actionError.code === 'event_not_published' && item.event_id ? (
            <Button
              variant="link"
              title={t('listing.openYardSale')}
              onPress={() => router.push({ pathname: '/my-yard-sales/[id]', params: { id: item.event_id! } })}
            />
          ) : null}
          {actionError.code === 'photos_required' ? (
            <Button
              variant="link"
              title={t('listing.addPhotos')}
              onPress={() => router.push({ pathname: '/listings/edit/[id]', params: { id: item.id } })}
            />
          ) : null}
        </Notice>
      ) : null}

      <View style={styles.actions}>
        {status === 'draft' ? (
          <Button title={t('listing.publish')} onPress={publish} loading={busy === 'publish'} />
        ) : null}
        {status === 'pending_payment' && item.pending_payment_id ? (
          <Button
            title={t('listing.pay')}
            onPress={() => router.push({ pathname: '/payment/[id]', params: { id: item.pending_payment_id! } })}
          />
        ) : null}
        {status === 'pending_payment' && !item.pending_payment_id ? (
          <Button title={t('listing.publish')} onPress={publish} loading={busy === 'publish'} />
        ) : null}
        {status === 'expired' || status === 'active' ? (
          <Button
            variant={status === 'expired' ? 'primary' : 'secondary'}
            title={t('listing.renew')}
            onPress={renew}
            loading={busy === 'renew'}
          />
        ) : null}
        {status === 'active' ? (
          <Button
            variant="secondary"
            title={t('listing.viewPublic')}
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
          />
        ) : null}
        {isEditable(status) ? (
          <Button
            variant="secondary"
            title={t('listing.edit')}
            onPress={() => router.push({ pathname: '/listings/edit/[id]', params: { id: item.id } })}
          />
        ) : null}
      </View>

      {status === 'active' ? (
        <View style={styles.section}>
          <Label variant="label">{t('listing.boost')}</Label>
          <Label variant="muted">{t('listing.boostHint')}</Label>
          <ChipRow>
            {(pricing.data?.boost_options ?? []).map((option) => (
              <Chip
                key={option.days}
                icon="flash-outline"
                label={t('listing.boostOption', { days: option.days, amount: formatRwf(option.fee_rwf) })}
                onPress={() => boost(option.days)}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {status === 'active' ? (
        <View style={styles.section}>
          <Label variant="label">{t('listing.stock')}</Label>
          <View style={styles.row}>
            <Input
              style={styles.fill}
              value={stock}
              onChangeText={setStock}
              keyboardType="number-pad"
              maxLength={3}
              accessibilityLabel={t('listing.stock')}
            />
            <Button variant="secondary" title={t('listing.updateStock')} onPress={saveStock} loading={busy === 'stock'} />
          </View>
          <Label variant="muted">{t('listing.stockHint')}</Label>
          <Button variant="secondary" title={t('listing.markSold')} onPress={markSold} loading={busy === 'sold'} />
        </View>
      ) : null}

      {status !== 'archived' && status !== 'removed' ? (
        <Button
          variant="danger"
          title={status === 'draft' ? t('listing.deleteDraft') : t('listing.archive')}
          onPress={remove}
          loading={busy === 'delete'}
        />
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: Spacing.md, gap: Spacing.md },
  header: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  photo: { width: 88, height: 88, borderRadius: Radius.md, backgroundColor: c.muted },
  noPhoto: { borderWidth: 1, borderColor: c.border },
  fill: { flex: 1, gap: Spacing.xs },
  bold: { fontWeight: '600' },
  actions: { gap: Spacing.sm },
  section: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
}));
