/** Shown to guests in place of a signed-in screen (Sell, Messages, Profile). */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { IconName } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';

export function LoginPrompt({
  icon,
  title,
  body,
  children,
}: {
  icon: IconName;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.content}>
        <View style={styles.icon}>
          <Ionicons name={icon} size={40} color={colors.primaryStrong} />
        </View>
        <Label variant="title" style={styles.center}>
          {title}
        </Label>
        <Label variant="muted" style={styles.center}>
          {body}
        </Label>
        <View style={styles.button}>
          <Button title={t('auth.login')} onPress={() => router.push('/login')} />
        </View>
        {children}
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.canvas },
  icon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: c.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: Spacing.md },
}));
