import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';

import { Centered, Label } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useI18n, type MessageKey } from '@/lib/i18n';

/** Screen for features that land after M0. */
export function Placeholder({
  title,
  body,
  icon,
}: {
  title: MessageKey;
  body: MessageKey;
  icon: ComponentProps<typeof Ionicons>['name'];
}) {
  const { t } = useI18n();
  return (
    <SafeAreaView style={styles.safe}>
      <Centered>
        <Ionicons name={icon} size={48} color={Colors.brand} />
        <Label variant="title">{t(title)}</Label>
        <Label variant="muted" style={styles.center}>
          {t(body)}
        </Label>
        <Label variant="label">{t('placeholder.soon')}</Label>
      </Centered>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  center: { textAlign: 'center' },
});
