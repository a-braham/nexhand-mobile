/**
 * Empty and offline states (`Mobile · Empty & Offline`).
 *
 * - `EmptyState`: icon in a soft circle, title, body and an optional action (same props as common's EmptyView,
 *   so it is a drop-in replacement).
 * - `OfflineBanner`: the dark pill shown above content that may be stale ("You're offline…").
 * - `OfflineState`: a full screen for "can't reach Nexhand", with the labelled placeholder illustration.
 *
 * The frame mixes "showing saved items" with an empty list and skeletons; DESIGN-REVIEW §5 says it contradicts
 * itself, so these are separate states: offline with content shows the banner over that content; offline with
 * nothing loaded shows OfflineState with Try again.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { IconName } from '@/components/common';
import { PlaceholderArt } from '@/components/placeholder-art';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

export function EmptyState({
  icon = 'file-tray-outline',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.empty}>
      <View style={styles.circle}>
        <Ionicons name={icon} size={40} color={colors.primary} />
      </View>
      <Label variant="subtitle" style={styles.center}>
        {title}
      </Label>
      {body ? (
        <Label variant="muted" style={styles.center}>
          {body}
        </Label>
      ) : null}
      {action}
    </View>
  );
}

export function OfflineBanner({ message }: { message?: string }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={18} color={colors.canvas} />
      <Label style={styles.bannerText}>{message ?? t('states.offline')}</Label>
    </View>
  );
}

export function OfflineState({ onRetry }: { onRetry?: () => void }) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.offline}>
      <PlaceholderArt
        file="offline-illustration.svg"
        label="Offline illustration (a phone with no signal, friendly, in brand teal)"
        size="600×450"
        icon="cloud-offline-outline"
        aspectRatio={4 / 3}
        style={styles.art}
      />
      <Label variant="subtitle" style={styles.center}>
        {t('states.offlineTitle')}
      </Label>
      <Label variant="muted" style={styles.center}>
        {t('states.offlineBody')}
      </Label>
      {onRetry ? <Button title={t('common.retry')} onPress={onRetry} style={styles.retry} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  center: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.xl },
  circle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radius.md,
    backgroundColor: c.ink,
  },
  bannerText: { flex: 1, color: c.canvas, fontWeight: '600', fontSize: 14 },
  offline: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  art: { width: '80%', maxWidth: 320, marginBottom: Spacing.md },
  retry: { alignSelf: 'stretch', marginTop: Spacing.sm },
}));
