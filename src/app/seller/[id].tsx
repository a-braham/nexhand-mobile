import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge } from '@/components/common';
import { ItemFeed } from '@/components/item-feed';
import { SellerRow } from '@/components/reputation';
import { RatingStats, ReviewCard, useReportReview } from '@/components/review-bits';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { users } from '@/lib/chat';
import { confirm, notify } from '@/lib/dialog';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { storefrontsApi } from '@/lib/markets';
import { useRequireLogin } from '@/lib/require-login';
import { reviewsApi } from '@/lib/reviews';
import { EMPTY_FILTERS, quote } from '@/lib/search';
import { makeStyles } from '@/lib/theme';
import type { PublicUser, Review } from '@/lib/types';

const PREVIEW_REVIEWS = 2;

/**
 * A member's public profile (`GET /v1/users/{id}`, works with no listings): the seller row with reputation
 * (DESIGN-BRIEF §2.2), stat cards, Follow (public storefronts only), Report and Block, the latest reviews,
 * and their live items (Meilisearch `seller.id = "…"`).
 */
export default function SellerScreen() {
  const styles = useStyles();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const reportReview = useReportReview();
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<'block' | 'follow' | null>(null);
  const [following, setFollowing] = useState<boolean | null>(null);
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const self = user?.id === id;
  const userId = user?.id;
  // `blocked_by_me` is only set when signed in (null for guests).
  const blocked = profile?.blocked_by_me ?? null;
  const slug = profile?.storefront_slug ?? null;

  // Reload when the signed-in user changes, so `blocked_by_me` and `following` match the session.
  useEffect(() => {
    let cancelled = false;
    users.get(id).then(
      (p) => {
        if (!cancelled) setProfile(p);
      },
      () => {
        if (!cancelled) setMissing(true);
      }
    );
    reviewsApi.forUser(id, { limit: PREVIEW_REVIEWS }).then(
      (page) => {
        if (!cancelled) setReviews(page.data);
      },
      () => {
        if (!cancelled) setReviews([]);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [id, userId]);

  // Follow works only for sellers with a public storefront; its state comes with the storefront.
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    storefrontsApi.get(slug).then(
      (store) => {
        if (!cancelled) setFollowing(!!store.following);
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [slug, userId]);

  const displayName = profile?.name || name || t('chat.someone');

  const toggleBlock = () =>
    requireLogin(async () => {
      // Re-read: the action may run right after logging in.
      const fresh = await users.get(id).catch(() => null);
      const isBlocked = fresh?.blocked_by_me ?? !!blocked;
      if (!isBlocked) {
        const ok = await confirm(t('block.confirmTitle', { name: displayName }), t('block.confirmBody'), {
          ok: t('block.block'),
          cancel: t('common.cancel'),
          destructive: true,
        });
        if (!ok) return;
      }
      setBusy('block');
      try {
        if (isBlocked) await users.unblock(id);
        else await users.block(id);
        setProfile((p) => (p ? { ...p, blocked_by_me: !isBlocked } : p));
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setBusy(null);
      }
    });

  const toggleFollow = () =>
    requireLogin(async () => {
      if (!slug) return;
      setBusy('follow');
      try {
        const fresh = await storefrontsApi.get(slug);
        const state = fresh.following ? await storefrontsApi.unfollow(id) : await storefrontsApi.follow(id);
        setFollowing(state.following);
        setProfile((p) => (p ? { ...p, reputation: { ...p.reputation, followers: state.followers } } : p));
      } catch (e) {
        notify(t('common.error'), errorMessage(t, e));
      } finally {
        setBusy(null);
      }
    });

  const report = () =>
    requireLogin(() => router.push({ pathname: '/report', params: { targetType: 'user', targetId: id } }));

  const openReviews = () => router.push({ pathname: '/reviews/[id]', params: { id, name: displayName } });

  const header = (
    <View style={styles.header}>
      {profile ? (
        <SellerRow seller={profile} />
      ) : (
        <Label variant="subtitle">{displayName}</Label>
      )}
      {missing ? <Label variant="muted">{t('seller.notFound')}</Label> : null}
      {blocked ? <Badge label={t('block.youBlocked')} tone="danger" /> : null}
      {profile ? <RatingStats reputation={profile.reputation} /> : null}

      {!self && !missing ? (
        <View style={styles.actions}>
          {slug ? (
            <Button
              style={styles.follow}
              variant={following ? 'soft' : 'primary'}
              title={following ? t('storefront.unfollow') : t('storefront.follow')}
              onPress={toggleFollow}
              loading={busy === 'follow'}
            />
          ) : null}
          <Button style={styles.action} variant="outline" title={t('seller.report')} onPress={report} />
          <Button
            style={styles.action}
            variant={blocked ? 'secondary' : 'outline'}
            title={blocked ? t('block.unblock') : t('block.block')}
            onPress={toggleBlock}
            loading={busy === 'block'}
          />
        </View>
      ) : null}

      {slug ? (
        <Button
          variant="link"
          icon="storefront-outline"
          title={t('storefront.visit')}
          onPress={() => router.push({ pathname: '/s/[slug]', params: { slug } })}
        />
      ) : null}

      {profile ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Label variant="label" style={styles.flex}>
              {t('review.sectionTitle', { count: profile.reputation.reviews_count })}
            </Label>
            {profile.reputation.reviews_count > 0 ? (
              <Button variant="link" title={t('review.seeAll')} onPress={openReviews} />
            ) : null}
          </View>
          {reviews && reviews.length === 0 ? <Label variant="muted">{t('review.none')}</Label> : null}
          {(reviews ?? []).map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              sellerName={displayName}
              showItem
              onReport={() => reportReview(review)}
            />
          ))}
        </View>
      ) : null}

      <Label variant="label">
        {profile ? t('seller.activeListings', { count: profile.active_listings }) : t('seller.items')}
      </Label>
    </View>
  );

  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title: displayName }} />
      <ItemFeed
        filters={EMPTY_FILTERS}
        extraFilter={[`seller.id = ${quote(id)}`]}
        header={header}
        emptyTitle={t('seller.empty')}
        emptyBody=""
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  flex: { flex: 1 },
  header: { gap: Spacing.md, paddingBottom: Spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  follow: { flexGrow: 2, flexBasis: 120 },
  action: { flexGrow: 1, flexBasis: 90 },
  section: { gap: Spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
}));
