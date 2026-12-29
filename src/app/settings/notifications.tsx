import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';

import { ErrorView, LoadingView } from '@/components/common';
import { Card, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/errors';
import { isMessageKey, useI18n } from '@/lib/i18n';
import { notificationPrefs } from '@/lib/preferences';
import { makeStyles, useColors } from '@/lib/theme';
import type { NotificationPref } from '@/lib/types';

/**
 * Notification preferences (API-M6.md §6): phone notifications per category. Switching one off stops pushes
 * only; notices still appear in the in-app list. Orders, payments and money are always sent.
 */
export default function NotificationSettingsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useI18n();
  const [prefs, setPrefs] = useState<NotificationPref[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPrefs((await notificationPrefs.get()).data);
      setError(null);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const toggle = async (category: string, push: boolean) => {
    setSaveError(null);
    const previous = prefs;
    setPrefs((list) => list?.map((p) => (p.category === category ? { ...p, push } : p)) ?? null);
    try {
      setPrefs((await notificationPrefs.put([{ category, push }])).data);
    } catch (e) {
      setPrefs(previous);
      setSaveError(errorMessage(t, e));
    }
  };

  if (error && !prefs) return <ErrorView message={error} onRetry={load} />;
  if (!prefs) return <LoadingView />;

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <Label variant="muted">{t('settings.notif.intro')}</Label>
      <Card>
        <View style={styles.row}>
          <Ionicons name="lock-closed-outline" size={20} color={colors.inkMuted} />
          <View style={styles.text}>
            <Label style={styles.title}>{t('settings.notif.always')}</Label>
            <Label variant="small">{t('settings.notif.alwaysHint')}</Label>
          </View>
          <Switch value disabled accessibilityLabel={t('settings.notif.always')} />
        </View>
      </Card>
      <Card style={styles.list}>
        {prefs.map((pref, index) => {
          const key = `settings.notif.cat.${pref.category}`;
          const hintKey = `${key}.hint`;
          const label = isMessageKey(key) ? t(key) : pref.category;
          return (
            <View key={pref.category} style={[styles.row, index > 0 && styles.divider]}>
              <View style={styles.text}>
                <Label style={styles.title}>{label}</Label>
                {isMessageKey(hintKey) ? <Label variant="small">{t(hintKey)}</Label> : null}
              </View>
              <Switch
                value={pref.push}
                onValueChange={(value) => toggle(pref.category, value)}
                trackColor={{ true: colors.primary, false: colors.muted }}
                accessibilityLabel={label}
              />
            </View>
          );
        })}
      </Card>
      {saveError ? <Label variant="error">{saveError}</Label> : null}
      <Label variant="small">{t('settings.notif.footer')}</Label>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  list: { paddingVertical: 0, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md },
  divider: { borderTopWidth: 1, borderTopColor: c.border },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
}));
