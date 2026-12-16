/** Shown to guests in place of a signed-in screen (Sell, Messages, Profile). */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { IconName } from '@/components/common';
import { Button, Label } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';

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
  const { t } = useI18n();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.content}>
        <Ionicons name={icon} size={48} color={Colors.brand} />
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.lg },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: Spacing.md },
});
