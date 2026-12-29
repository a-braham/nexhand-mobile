/** Pop-up pieces (M4): booking status badge, booking rows, the check-in QR, table type rows. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Badge } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { formatKigaliDay } from '@/lib/events';
import { formatRwf } from '@/lib/format';
import { usePricing } from '@/lib/catalog';
import { useI18n } from '@/lib/i18n';
import type { Booking, BookingStatus, TableType } from '@/lib/types';
import { makeStyles, useColors } from '@/lib/theme';

type Tone = 'neutral' | 'brand' | 'warning' | 'danger' | 'info';

const BOOKING_TONE: Record<BookingStatus, Tone> = {
  pending_payment: 'warning',
  pending_approval: 'info',
  confirmed: 'brand',
  checked_in: 'brand',
  no_show: 'danger',
  cancelled: 'neutral',
  rejected: 'danger',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`bookingStatus.${status}`)} tone={BOOKING_TONE[status] ?? 'neutral'} />;
}

/**
 * One booking in a list. `side` = seller: the pop-up and the table; organizer: the seller and the
 * table, with an Approve button for `pending_approval` when `onApprove` is given.
 */
export function BookingRow({
  booking,
  side,
  onPress,
  onApprove,
  approving,
}: {
  booking: Booking;
  side: 'seller' | 'organizer';
  onPress: () => void;
  onApprove?: () => void;
  approving?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const photo = side === 'seller' ? booking.event.venue?.photos[0] : booking.seller.avatar_url;
  const title =
    side === 'seller' ? booking.event.title : booking.seller.name || t('chat.someone');
  const subtitle =
    side === 'seller'
      ? `${formatKigaliDay(t, booking.event.starts_at)} · ${booking.event.venue?.name ?? ''} · ${booking.table_type.name}`
      : `${booking.table_type.name} · ${formatRwf(booking.total_rwf)} · ${t('booking.itemCount', { count: booking.item_count })}`;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {photo ? (
        <Image source={{ uri: photo }} style={side === 'seller' ? styles.thumb : styles.avatar} contentFit="cover" />
      ) : (
        <View style={[side === 'seller' ? styles.thumb : styles.avatar, styles.empty]}>
          <Ionicons name={side === 'seller' ? 'grid-outline' : 'person'} size={22} color={colors.inkMuted} />
        </View>
      )}
      <View style={styles.fill}>
        <Label numberOfLines={1} style={styles.bold}>
          {title}
        </Label>
        <Label variant="muted" numberOfLines={1} style={styles.small}>
          {subtitle}
        </Label>
        <View style={styles.badges}>
          <BookingStatusBadge status={booking.status} />
          {booking.contest && !booking.contest.decision ? <Badge label={t('booking.contested')} tone="warning" /> : null}
        </View>
      </View>
      {onApprove && booking.status === 'pending_approval' ? (
        <View style={styles.approve}>
          <Button title={t('organizer.approve')} onPress={onApprove} loading={approving} />
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
      )}
    </Pressable>
  );
}

/**
 * The seller's check-in pass (`My Booking`): status line, the QR the organizer scans and the 6-digit code to
 * read out, on the dark brand card. The QR stays dark on white in both themes.
 */
export function CheckInPass({ qr, code, status }: { qr: string; code: string; status?: string }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const checkInHours = usePricing().data?.events.check_in_opens_hours;
  return (
    <View style={styles.pass}>
      <View style={styles.passStatus}>
        <Ionicons name="checkmark-circle-outline" size={18} color={colors.accent} />
        <Label style={styles.passStatusText}>{status ?? t('booking.checkInTitle')}</Label>
      </View>
      <View style={styles.qr} accessible accessibilityLabel={t('booking.qrLabel')}>
        <QRCode value={qr} size={180} color={colors.qrDark} backgroundColor={colors.qrLight} quietZone={8} />
      </View>
      <View style={styles.digits} accessible accessibilityLabel={`${t('booking.codeLabel')}: ${code.split('').join(' ')}`}>
        {code.split('').map((digit, i) => (
          <View key={i} style={styles.digit}>
            <Label style={styles.digitText}>{digit}</Label>
          </View>
        ))}
      </View>
      <Label style={styles.passHint}>
        {t('booking.checkInHint')}
        {checkInHours != null ? ` ${t('booking.checkInOpens', { count: checkInHours })}` : ''}
      </Label>
    </View>
  );
}

/** A table type as a radio card (`Book Table`): name, left / Full, deposit, fee. Full types are disabled. */
export function TableTypeRow({
  table,
  selected = false,
  onSelect,
  canBook,
}: {
  table: TableType;
  selected?: boolean;
  onSelect?: () => void;
  canBook: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  const soldOut = table.available <= 0;
  const disabled = !canBook || soldOut || !onSelect;
  const meta = [
    soldOut ? t('popUp.full') : t('popUp.left', { count: table.available }),
    table.deposit_rwf > 0 ? t('popUp.deposit', { amount: formatRwf(table.deposit_rwf) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onSelect}
      style={[styles.table, selected && styles.tableOn, soldOut && styles.tableOff]}>
      {canBook ? (
        <Ionicons
          name={selected ? 'radio-button-on' : 'radio-button-off'}
          size={26}
          color={selected ? colors.primary : colors.inkMuted}
        />
      ) : null}
      <View style={styles.fill}>
        <Label style={styles.tableName}>{table.name}</Label>
        <Label variant="small">{meta}</Label>
        {table.description ? <Label variant="small">{table.description}</Label> : null}
      </View>
      <Label style={styles.tablePrice}>{table.price_rwf > 0 ? formatRwf(table.price_rwf) : t('popUp.freeTable')}</Label>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  small: { fontSize: 13 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.muted },
  approve: { minWidth: 100 },
  pass: {
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: c.brand,
  },
  passStatus: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' },
  passStatusText: { color: c.accent, fontWeight: '700', fontSize: 15 },
  qr: { padding: Spacing.sm, backgroundColor: c.qrLight, borderRadius: Radius.md },
  digits: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
  digit: {
    width: 42,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: c.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: { color: c.onPrimary, fontSize: 26, fontWeight: '800' },
  passHint: { color: c.onPrimary, opacity: 0.85, textAlign: 'center', fontSize: 14 },
  table: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    minHeight: 68,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  tableOn: { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primarySoft },
  tableOff: { opacity: 0.6 },
  tableName: { fontSize: 17, fontWeight: '700' },
  tablePrice: { fontSize: 16, fontWeight: '800' },
  tableHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
}));
