/** The Sell menu (`Mobile · Sell Menu`): what the (+) tab opens. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { type IconName } from '@/components/common';
import { YardSaleSuggestionCard } from '@/components/event-bits';
import { Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { usePricing } from '@/lib/catalog';
import { formatRwf } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useRequireLogin } from '@/lib/require-login';
import { makeStyles, useColors } from '@/lib/theme';

type Tone = 'primary' | 'accent' | 'success' | 'muted';

export function SellMenu({ onNavigate }: { onNavigate?: () => void }) {
  const styles = useStyles();
  const { t } = useI18n();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const pricing = usePricing().data;
  const isOrganizer = !!user?.roles.includes('organizer');

  const go = (path: Parameters<typeof router.push>[0]) => {
    onNavigate?.();
    requireLogin(() => router.push(path));
  };

  const pass = pricing?.yard_sale;
  return (
    <View style={styles.list}>
      <Label variant="title" style={styles.title}>
        {t('sellMenu.title')}
      </Label>
      <MenuRow
        icon="camera-outline"
        tone="primary"
        title={t('sellMenu.post')}
        subtitle={t('sellMenu.postHint')}
        onPress={() => go('/post')}
      />
      <MenuRow
        icon="home-outline"
        tone="accent"
        title={t('sellMenu.yardSale')}
        subtitle={
          pass
            ? t('sellMenu.yardSaleHint', { amount: formatRwf(pass.pass_fee_rwf), max: pass.max_items })
            : t('sellMenu.yardSaleHintShort')
        }
        onPress={() => go('/my-yard-sales/new')}
      />
      <MenuRow
        icon="ticket-outline"
        tone="success"
        title={t('sellMenu.table')}
        subtitle={t('sellMenu.tableHint')}
        onPress={() => {
          onNavigate?.();
          router.push({ pathname: '/yard-sales', params: { type: 'pop_up' } });
        }}
      />
      <MenuRow
        icon="calendar-outline"
        tone="muted"
        title={t('sellMenu.event')}
        subtitle={t('sellMenu.eventHint')}
        action={isOrganizer ? undefined : t('sellMenu.apply')}
        dimmed={!isOrganizer}
        onPress={() => go(isOrganizer ? '/organizer' : '/organizer/apply')}
      />
      <YardSaleSuggestionCard />
    </View>
  );
}

function MenuRow({
  icon,
  tone,
  title,
  subtitle,
  action,
  dimmed,
  onPress,
}: {
  icon: IconName;
  tone: Tone;
  title: string;
  subtitle: string;
  action?: string;
  dimmed?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const bg = { primary: colors.primarySoft, accent: colors.warningSoft, success: colors.successSoft, muted: colors.muted }[
    tone
  ];
  const fg = { primary: colors.primaryStrong, accent: colors.ink, success: colors.success, muted: colors.inkMuted }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.icon, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={22} color={fg} />
      </View>
      <View style={styles.text}>
        <Label style={[styles.rowTitle, dimmed && styles.dimmed]}>{title}</Label>
        <Label variant="small">{subtitle}</Label>
      </View>
      {action ? (
        <View style={styles.action}>
          <Label style={styles.actionText}>{action}</Label>
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  list: { gap: Spacing.sm + 4 },
  title: { fontSize: 24, marginBottom: Spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  pressed: { opacity: 0.7 },
  icon: { width: 48, height: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 17, fontWeight: '700' },
  dimmed: { color: c.inkMuted },
  action: { backgroundColor: c.primarySoft, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  actionText: { color: c.primaryStrong, fontWeight: '700', fontSize: 14 },
}));
