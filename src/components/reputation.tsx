/**
 * Reputation (DESIGN-BRIEF §2.2, API-M6.md §2) from `PublicUser.reputation`.
 *
 * - Full row: sales · disputes lost · followers (public storefronts only, `followers` is null otherwise) ·
 *   member since, with the average (once `rating_average` is set, i.e. `reviews.min_to_show` reached) or
 *   "New seller" before that.
 * - Compact: "★ 4.8 (23) · 48 sales" or "New seller · 48 sales", for the chat header and checkout groups.
 * - Verified belongs on the seller row (next to the name), never among the item badges.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/common';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';
import type { Locale, Reputation } from '@/lib/types';

/** "4.8" (EN) / "4,8" (RW: decimals take a comma). */
export function formatRating(value: number, locale: Locale): string {
  const text = (Math.round(value * 10) / 10).toFixed(1);
  return locale === 'rw' ? text.replace('.', ',') : text;
}

/** "Jan 2027" / "Mut 2027" (month names from the dictionary). */
export function useMonthYear() {
  const { t } = useI18n();
  return (iso: string | null | undefined) => {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return `${t(`month.${date.getMonth()}` as 'month.0')} ${date.getFullYear()}`;
  };
}

/** The rating part: "★ 4.8 (23 reviews)", or "New seller". */
export function RatingText({ reputation, compact = false }: { reputation: Reputation; compact?: boolean }) {
  const { t, locale } = useI18n();
  if (reputation.new_seller || reputation.rating_average == null) return <>{t('reputation.newSeller')}</>;
  const rating = formatRating(reputation.rating_average, locale);
  return (
    <>
      {compact
        ? t('reputation.ratingShort', { rating, count: reputation.reviews_count })
        : t('reputation.rating', { rating, count: reputation.reviews_count })}
    </>
  );
}

/** One line of reputation facts under a seller's name. */
export function ReputationLine({
  reputation,
  memberSince,
  compact = false,
  showFollowers = true,
}: {
  reputation: Reputation;
  memberSince?: string | null;
  compact?: boolean;
  showFollowers?: boolean;
}) {
  const { t } = useI18n();
  const monthYear = useMonthYear();
  const parts: string[] = [t('reputation.sales', { count: reputation.completed_sales })];
  if (!compact) {
    parts.push(t('reputation.disputesLost', { count: reputation.disputes_lost }));
    if (showFollowers && reputation.followers != null) {
      parts.push(t('reputation.followers', { count: reputation.followers }));
    }
    if (memberSince) parts.push(t('reputation.memberSince', { date: monthYear(memberSince) }));
  }
  return (
    <Label variant="small" numberOfLines={compact ? 1 : 3}>
      <RatingText reputation={reputation} compact={compact} />
      {' · '}
      {parts.join(' · ')}
    </Label>
  );
}

export function VerifiedBadge({ withLabel = false }: { withLabel?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  if (!withLabel) {
    return (
      <Ionicons
        name="checkmark-circle-outline"
        size={18}
        color={colors.primary}
        accessibilityLabel={t('reputation.verified')}
      />
    );
  }
  return (
    <View style={styles.verified} accessibilityLabel={t('reputation.verifiedSeller')}>
      <Ionicons name="checkmark-circle-outline" size={14} color={colors.primary} />
      <Label style={styles.verifiedText}>{t('reputation.verified')}</Label>
    </View>
  );
}

type SellerLike = {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  verified?: boolean;
  member_since?: string | null;
  reputation?: Reputation | null;
};

/**
 * The seller row: avatar, name + Verified, reputation line, and an optional action on the right (Follow).
 * `compact` keeps it to one line for chat headers and checkout groups.
 */
export function SellerRow({
  seller,
  onPress,
  right,
  compact = false,
  showFollowers = true,
}: {
  seller: SellerLike;
  onPress?: () => void;
  right?: React.ReactNode;
  compact?: boolean;
  showFollowers?: boolean;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Avatar uri={seller.avatar_url} name={seller.name} size={compact ? 36 : 48} />
        <View style={styles.text}>
          <View style={styles.nameRow}>
            <Label style={[styles.name, compact && styles.nameCompact]} numberOfLines={1}>
              {seller.name || t('chat.someone')}
            </Label>
            {(seller.verified ?? seller.reputation?.verified) ? <VerifiedBadge /> : null}
          </View>
          {seller.reputation ? (
            <ReputationLine
              reputation={seller.reputation}
              memberSince={compact ? null : seller.member_since}
              compact={compact}
              showFollowers={showFollowers}
            />
          ) : null}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  name: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  nameCompact: { fontSize: 16 },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: c.primarySoft,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  verifiedText: { color: c.primaryStrong, fontSize: 12, fontWeight: '700' },
}));
