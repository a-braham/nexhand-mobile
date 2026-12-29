/** Market pieces (M5): stall status badge, stall rows, stall types, market days, vendors, the rule line. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { formatSession } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatDay, formatRecurrence, type MarketDay } from '@/lib/markets';
import type { EventHost, Recurrence, Stall, StallStatus, TableType, Vendor } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Tone = 'neutral' | 'brand' | 'warning' | 'danger' | 'info' | 'success';

const STALL_TONE: Record<StallStatus, Tone> = {
  pending_payment: 'warning',
  pending_approval: 'info',
  active: 'success',
  grace: 'warning',
  ended: 'neutral',
  cancelled: 'neutral',
  rejected: 'danger',
};

export function StallStatusBadge({ status }: { status: StallStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`stallStatus.${status}`)} tone={STALL_TONE[status] ?? 'neutral'} />;
}

/** The weekly rule in words, with the next day under it. */
export function MarketRule({
  recurrence,
  nextDay,
}: {
  recurrence: Recurrence | null | undefined;
  nextDay?: { starts_at: string | number; ends_at: string | number } | null;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.rule}>
      {recurrence ? (
        <View style={styles.ruleRow}>
          <Ionicons name="repeat" size={16} color={colors.primary} />
          <Label style={styles.fill}>{formatRecurrence(t, recurrence)}</Label>
        </View>
      ) : null}
      {nextDay ? (
        <View style={styles.ruleRow}>
          <Ionicons name="calendar-outline" size={16} color={colors.primary} />
          <Label style={[styles.fill, styles.bold]}>{t('market.nextDay', { day: formatSession(t, nextDay) })}</Label>
        </View>
      ) : null}
      <Label variant="muted" style={styles.small}>
        {t('yardSale.kigaliTime')}
      </Label>
    </View>
  );
}

/** Coming market days; cancelled ones are struck through. `onCancel` adds a button per open day (organizer). */
export function MarketDays({
  days,
  onCancel,
  cancelling,
}: {
  days: MarketDay[];
  onCancel?: (day: MarketDay) => void;
  cancelling?: string | null;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  if (days.length === 0) return <Label variant="muted">{t('market.noDays')}</Label>;
  return (
    <View style={styles.days}>
      {days.map((day) => (
        <View key={day.date} style={styles.dayRow}>
          <Ionicons
            name={day.cancelled ? 'close-circle-outline' : 'calendar-outline'}
            size={16}
            color={day.cancelled ? colors.danger : colors.inkMuted}
          />
          <Label style={[styles.fill, day.cancelled && styles.struck]} numberOfLines={1}>
            {day.session ? formatSession(t, day.session) : formatDay(t, day.date)}
          </Label>
          {day.cancelled ? <Badge label={t('market.dayCancelled')} tone="danger" /> : null}
          {!day.cancelled && onCancel ? (
            <Button
              variant="link"
              title={t('market.cancelDay')}
              onPress={() => onCancel(day)}
              loading={cancelling === day.date}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** A stall type on the market page: monthly fee, availability, and Take a stall. */
export function StallTypeRow({
  table,
  onTake,
  canTake,
  taking,
}: {
  table: TableType;
  onTake?: () => void;
  canTake: boolean;
  taking?: boolean;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  const full = table.available <= 0;
  return (
    <View style={styles.table}>
      <View style={styles.tableHead}>
        <Label style={[styles.bold, styles.fill]}>{table.name}</Label>
        <Badge
          label={full ? t('market.full') : t('popUp.available', { available: table.available, quantity: table.quantity })}
          tone={full ? 'warning' : 'brand'}
        />
      </View>
      {table.description ? <Label variant="muted">{table.description}</Label> : null}
      <Label>{table.price_rwf > 0 ? t('market.perMonth', { amount: formatRwf(table.price_rwf) }) : t('market.freeStall')}</Label>
      {canTake && onTake ? <Button title={t('market.take')} onPress={onTake} disabled={full} loading={taking} /> : null}
    </View>
  );
}

function Avatar({ user, size = 44 }: { user: EventHost; size?: number }) {
  const colors = useColors();
  const styles = useStyles();
  const style = { width: size, height: size, borderRadius: size / 2 };
  return user.avatar_url ? (
    <Image source={{ uri: user.avatar_url }} style={style} contentFit="cover" />
  ) : (
    <View style={[style, styles.empty]}>
      <Ionicons name="person" size={size / 2} color={colors.inkMuted} />
    </View>
  );
}

/** A vendor at a market: opens their storefront when it's public, else their profile. */
export function VendorRow({ vendor }: { vendor: Vendor }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const open = () =>
    vendor.storefront_slug
      ? router.push({ pathname: '/s/[slug]', params: { slug: vendor.storefront_slug } })
      : router.push({ pathname: '/seller/[id]', params: { id: vendor.user.id, name: vendor.user.name ?? '' } });
  return (
    <Pressable accessibilityRole="link" onPress={open} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Avatar user={vendor.user} />
      <View style={styles.fill}>
        <View style={styles.nameRow}>
          <Label style={styles.bold} numberOfLines={1}>
            {vendor.user.name || t('chat.someone')}
          </Label>
          {vendor.user.verified ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} /> : null}
        </View>
        <Label variant="muted" style={styles.small} numberOfLines={1}>
          {vendor.stall_label || vendor.stall_type}
          {vendor.storefront_slug ? ` · ${t('storefront.visit')}` : ''}
        </Label>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
    </Pressable>
  );
}

/**
 * One stall in a list. `side` = vendor: the market and the stall type; organizer: the vendor, with
 * an Approve button for `pending_approval` when `onApprove` is given.
 */
export function StallRow({
  stall,
  side,
  onPress,
  onApprove,
  approving,
}: {
  stall: Stall;
  side: 'vendor' | 'organizer';
  onPress: () => void;
  onApprove?: () => void;
  approving?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const paidDate = stall.paid_through ? formatDay(t, stall.paid_through) : null;
  const label = stall.label || stall.stall_type.name;

  if (side === 'vendor') {
    // `Mobile · My Stalls`: cover, market + status, "sign · number · type", the month and items.
    return (
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        {stall.market.cover_url ? (
          <Image source={{ uri: stall.market.cover_url }} style={styles.cover} contentFit="cover" />
        ) : (
          <View style={[styles.cover, styles.empty]}>
            <Ionicons name="storefront-outline" size={28} color={colors.inkMuted} />
          </View>
        )}
        <View style={styles.cardBody}>
          <View style={styles.cardHead}>
            <Label style={styles.cardTitle}>{stall.market.title}</Label>
            <StallStatusBadge status={stall.status} />
          </View>
          <Label style={styles.label}>{label}</Label>
          {stall.market.venue?.name ? <Label variant="small">{stall.market.venue.name}</Label> : null}
          {paidDate ? <Line label={t('stall.paidThrough')} value={paidDate} /> : null}
          {stall.grace_until ? <Line label={t('stall.graceUntil')} value={formatDay(t, stall.grace_until)} /> : null}
          <Line label={t('stalls.itemsAtStall')} value={String(stall.item_count)} />
          {stall.cancel_at_period_end ? <Badge label={t('stall.leaving')} tone="warning" /> : null}
        </View>
      </Pressable>
    );
  }

  const paid = paidDate ? ` · ${t('stall.paidThroughShort', { date: paidDate })}` : '';
  const subtitle = `${label} · ${t('market.perMonth', { amount: formatRwf(stall.price_rwf) })}${paid}`;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Avatar user={stall.vendor} size={48} />
      <View style={styles.fill}>
        <Label numberOfLines={1} style={styles.bold}>
          {stall.vendor.name || t('chat.someone')}
        </Label>
        <Label variant="muted" numberOfLines={2} style={styles.small}>
          {subtitle}
        </Label>
        <View style={styles.badges}>
          <StallStatusBadge status={stall.status} />
          {stall.cancel_at_period_end ? <Badge label={t('stall.leaving')} tone="warning" /> : null}
        </View>
      </View>
      {onApprove && stall.status === 'pending_approval' ? (
        <View style={styles.approve}>
          <Button title={t('organizer.approve')} onPress={onApprove} loading={approving} />
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
      )}
    </Pressable>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Label variant="small" style={styles.fill}>
        {label}
      </Label>
      <Label style={styles.lineValue}>{value}</Label>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  struck: { textDecorationLine: 'line-through', color: c.inkMuted },
  pressed: { opacity: 0.7 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  rule: { gap: Spacing.xs },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  days: { gap: Spacing.xs },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 32 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.muted },
  approve: { minWidth: 100 },
  card: {
    backgroundColor: c.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
    marginBottom: Spacing.md,
  },
  cover: { width: '100%', height: 110 },
  cardBody: { padding: Spacing.md, gap: 6 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  cardTitle: { flex: 1, minWidth: 140, fontSize: 18, fontWeight: '800' },
  label: { fontWeight: '700', color: c.inkMuted },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  lineValue: { fontWeight: '700', fontSize: 14, textAlign: 'right', flexShrink: 1 },
  table: { gap: Spacing.xs, padding: Spacing.md, borderRadius: Radius.md, backgroundColor: c.muted },
  tableHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
}));
