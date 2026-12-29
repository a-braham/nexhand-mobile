import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Wordmark } from '@/components/brand';
import { PlaceholderArt } from '@/components/placeholder-art';
import { Button, Label } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { LOCALES, useI18n } from '@/lib/i18n';
import { makeStyles, useColors } from '@/lib/theme';
import { markWelcomeSeen } from '@/lib/welcome';

/** `Mobile · Welcome`: first launch for guests. Phone + SMS only (no email or SSO). */
export default function WelcomeScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, locale, setLocale } = useI18n();

  const leave = async (toLogin: boolean) => {
    await markWelcomeSeen();
    if (toLogin) router.replace('/login');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PlaceholderArt
          file="welcome-photo.svg"
          label="Welcome photo (people trading at a Kigali yard sale or market, hills behind)"
          size="1200×1600"
          icon="people-outline"
          style={styles.photo}
        />
        <Wordmark width={170} />
        <Label variant="title" style={styles.headline}>
          {t('welcome.headline')}
        </Label>
        <Label variant="muted">{t('welcome.body')}</Label>
        <Button variant="accent" title={t('welcome.create')} onPress={() => leave(true)} />
        <Button variant="outline" title={t('welcome.login')} onPress={() => leave(true)} />
        <Pressable accessibilityRole="button" onPress={() => leave(false)} style={styles.browse} hitSlop={8}>
          <Label style={styles.browseText}>{t('welcome.browse')}</Label>
          <Ionicons name="arrow-forward" size={18} color={colors.ink} />
        </Pressable>
        <View style={styles.langs}>
          {LOCALES.map((l, i) => (
            <View key={l.value} style={styles.langRow}>
              {i > 0 ? <Label variant="small"> · </Label> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: locale === l.value }}
                onPress={() => setLocale(l.value)}
                hitSlop={10}>
                <Label style={[styles.lang, locale === l.value && styles.langOn]}>{l.label}</Label>
              </Pressable>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.canvas },
  content: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1, justifyContent: 'flex-end' },
  photo: { flexGrow: 1, minHeight: 220, marginBottom: Spacing.sm },
  headline: { fontSize: 32, lineHeight: 38 },
  browse: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  browseText: { fontWeight: '700', fontSize: 16 },
  langs: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  langRow: { flexDirection: 'row', alignItems: 'center' },
  lang: { fontSize: 14, color: c.inkMuted, fontWeight: '600' },
  langOn: { color: c.ink, fontWeight: '800' },
}));
