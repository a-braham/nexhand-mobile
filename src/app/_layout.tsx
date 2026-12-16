import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, Centered, Label } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/lib/auth';
import { BrowseProvider } from '@/lib/browse';
import { FavoritesProvider } from '@/lib/favorites';
import { I18nProvider, useI18n } from '@/lib/i18n';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { ready, user, bootError, retryBoot } = useAuth();
  const { t } = useI18n();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  if (bootError && !user) {
    return (
      <Centered>
        <Label variant="subtitle">{t('common.error')}</Label>
        <Label variant="muted">{bootError}</Label>
        <Button title={t('common.retry')} onPress={retryBoot} />
      </Centered>
    );
  }

  const pushed = {
    headerShown: true,
    headerTintColor: Colors.brand,
    headerTitleStyle: { color: Colors.text },
    headerBackButtonDisplayMode: 'minimal',
  } as const;
  const sheet = { ...pushed, presentation: 'modal' } as const;

  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Every signed-in route is listed here: routes left out would not be protected. */}
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="item/[id]" options={pushed} />
        <Stack.Screen name="seller/[id]" options={{ ...pushed, title: t('seller.items') }} />
        <Stack.Screen name="category/[id]" options={pushed} />
        <Stack.Screen name="filters" options={{ ...sheet, title: t('filters.title') }} />
        <Stack.Screen name="report" options={{ ...sheet, title: t('report.title') }} />
        <Stack.Screen name="listings/index" options={{ ...pushed, title: t('profile.myListings') }} />
        <Stack.Screen name="listings/[id]" options={{ ...pushed, title: t('listing.title') }} />
        <Stack.Screen name="listings/edit/[id]" options={{ ...pushed, title: t('edit.title') }} />
        <Stack.Screen name="payment/[id]" options={{ ...pushed, title: t('payment.title') }} />
        <Stack.Screen name="saved" options={{ ...pushed, title: t('profile.savedItems') }} />
        <Stack.Screen name="payments" options={{ ...pushed, title: t('profile.payments') }} />
        <Stack.Screen name="prohibited" options={{ ...pushed, title: t('prohibited.title') }} />
      </Stack.Protected>
    </Stack>
  );

  return (
    <BrowseProvider>
      <FavoritesProvider>{stack}</FavoritesProvider>
    </BrowseProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
