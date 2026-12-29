/**
 * "Log in to continue" sheet for guests (`Mobile · Item · Guest · Log in sheet`, DESIGN-BRIEF §6). Guests can
 * browse; buying, offers, saving and messages need a login. `gate(action)` runs the action when signed in;
 * otherwise it opens this sheet, and "Log in" goes to the phone login and runs the action right after.
 */
import { type ReactNode, useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaceholderArt } from '@/components/placeholder-art';
import { Button, Label } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useRequireLogin } from '@/lib/require-login';
import { makeStyles } from '@/lib/theme';

export function useGuestGate(): [(action: () => void) => void, ReactNode] {
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [pending, setPending] = useState<(() => void) | null>(null);

  const gate = useCallback(
    (action: () => void) => {
      if (user) action();
      else setPending(() => action);
    },
    [user]
  );

  const sheet = (
    <GuestSheet
      visible={!!pending && !user}
      onClose={() => setPending(null)}
      onLogin={() => {
        const action = pending;
        setPending(null);
        requireLogin(action ?? undefined);
      }}
    />
  );
  return [gate, sheet];
}

export function GuestSheet({
  visible,
  onClose,
  onLogin,
}: {
  visible: boolean;
  onClose: () => void;
  onLogin: () => void;
}) {
  const styles = useStyles();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} accessibilityLabel={t('guest.keepBrowsing')} />
      <View style={[styles.sheet, { paddingBottom: Spacing.lg + insets.bottom }]}>
        <ScrollView contentContainerStyle={styles.content} bounces={false}>
          <View style={styles.grabber} />
          <PlaceholderArt
            file="guest-login-sheet.svg"
            label="Guest log-in sheet art (a buyer and seller handing over an item, Kigali street)"
            size="1200×600"
            icon="people-outline"
            aspectRatio={2}
          />
          <Label variant="title" style={styles.title}>
            {t('guest.title')}
          </Label>
          <Label variant="muted">{t('guest.body')}</Label>
          <Button title={t('guest.login')} onPress={onLogin} />
          <Button variant="soft" title={t('guest.keepBrowsing')} onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
  },
  content: { padding: Spacing.lg, gap: Spacing.md },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: Radius.pill,
    backgroundColor: c.border,
    marginTop: -Spacing.sm,
  },
  title: { fontSize: 24 },
}));
