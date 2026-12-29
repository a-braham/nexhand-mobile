import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, Centered, Label } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { BrowseProvider } from '@/lib/browse';
import { CartProvider } from '@/lib/cart';
import { FavoritesProvider } from '@/lib/favorites';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { registerForPush, usePushNavigation } from '@/lib/push';
import { RealtimeProvider } from '@/lib/realtime';
import { useWelcomeOnFirstLaunch } from '@/lib/welcome';
import { ThemeProvider, useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

/** Deep links (e.g. a shared item) get the tabs underneath, so "back" works. */
export const unstable_settings = { anchor: '(tabs)' };

function RootNavigator() {
  const { colors, scheme, ready: themeReady } = useTheme();
  const { ready: authReady, user, bootError, retryBoot } = useAuth();
  const ready = authReady && themeReady;
  const { t } = useI18n();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Push: register this device after login; open the right screen when a push is tapped.
  const userId = user?.id;
  useEffect(() => {
    if (userId) registerForPush();
  }, [userId]);
  usePushNavigation(!!userId);
  useWelcomeOnFirstLaunch(ready, !!userId);

  if (!ready) return null;
  const statusBar = <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;

  if (bootError && !user) {
    return (
      <Centered>
        {statusBar}
        <Label variant="subtitle">{t('common.error')}</Label>
        <Label variant="muted">{bootError}</Label>
        <Button title={t('common.retry')} onPress={retryBoot} />
      </Centered>
    );
  }

  const pushed = {
    headerShown: true,
    headerTintColor: colors.ink,
    headerTitleStyle: { color: colors.ink, fontWeight: '700' },
    headerStyle: { backgroundColor: colors.canvas },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
  } as const;
  const sheet = { ...pushed, presentation: 'modal' } as const;

  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      {/* Public: guests can browse everything here (SPEC §4); actions ask them to log in. */}
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="item/[id]" options={pushed} />
      <Stack.Screen name="seller/[id]" options={{ ...pushed, title: t('seller.profile') }} />
      <Stack.Screen name="category/[id]" options={pushed} />
      <Stack.Screen name="filters" options={{ ...sheet, title: t('filters.title') }} />
      <Stack.Screen name="prohibited" options={{ ...pushed, title: t('prohibited.title') }} />
      <Stack.Screen name="login" options={{ ...sheet, title: t('auth.title') }} />
      <Stack.Screen name="protection" options={{ ...sheet, title: t('protection.title') }} />
      {/* M3: yard sales are public; RSVP asks guests to log in. */}
      <Stack.Screen name="yard-sales" options={{ ...pushed, title: t('yardSales.title') }} />
      <Stack.Screen name="yard-sale/[id]" options={pushed} />
      {/* M4: pop-ups are public too; booking a table asks guests to log in. */}
      <Stack.Screen name="pop-up/[id]" options={pushed} />
      {/* M5: markets and storefronts are public; taking a stall or following asks guests to log in. */}
      <Stack.Screen name="market/[id]" options={pushed} />
      <Stack.Screen name="s/[slug]" options={pushed} />
      {/* M6a: the (+) tab's Sell menu sheet (D1). */}
      <Stack.Screen
        name="sell-menu"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: 'fitToContents',
          sheetGrabberVisible: true,
          sheetCornerRadius: 24,
          contentStyle: { backgroundColor: colors.surface },
        }}
      />
      {/* M6a public routes · shell */}
      <Stack.Screen name="welcome" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
      {/* M6a public routes · A */}

      {/* M6a public routes · B */}
      <Stack.Screen name="reviews/[id]" options={{ ...pushed, title: t('review.statReviews') }} />

      {/* M6a public routes · C */}
      <Stack.Screen name="settings/index" options={{ ...pushed, title: t('settings.title') }} />
      <Stack.Screen
        name="settings/theme"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: 'fitToContents',
          sheetGrabberVisible: true,
          sheetCornerRadius: 24,
          contentStyle: { backgroundColor: colors.surface },
        }}
      />

      {/* M6a public routes · D */}

      {/* M6a public routes · E */}
      {/* Signed-in only. Every such route is listed here: routes left out would not be protected. */}
      <Stack.Protected guard={!!user} redirectTo="login">
        <Stack.Screen name="report" options={{ ...sheet, title: t('report.title') }} />
        <Stack.Screen name="offer" options={{ ...sheet, title: t('offer.title') }} />
        <Stack.Screen name="chat/[id]" options={{ ...pushed, title: '' }} />
        <Stack.Screen name="notifications" options={{ ...pushed, title: t('notifications.title') }} />
        <Stack.Screen name="blocked" options={{ ...pushed, title: t('blocked.title') }} />
        <Stack.Screen name="listings/index" options={{ ...pushed, title: t('profile.myListings') }} />
        <Stack.Screen name="listings/[id]" options={{ ...pushed, title: t('listing.title') }} />
        <Stack.Screen name="listings/edit/[id]" options={{ ...pushed, title: t('edit.title') }} />
        <Stack.Screen name="payment/[id]" options={{ ...pushed, title: t('payment.title') }} />
        <Stack.Screen name="saved" options={{ ...pushed, title: t('profile.savedItems') }} />
        <Stack.Screen name="payments" options={{ ...pushed, title: t('profile.payments') }} />
        {/* M2a: Buyer Protection */}
        <Stack.Screen name="cart" options={{ ...pushed, title: t('cart.title') }} />
        <Stack.Screen name="checkout/[id]" options={{ ...pushed, title: t('checkout.title') }} />
        <Stack.Screen name="orders/index" options={{ ...pushed, title: t('orders.title') }} />
        <Stack.Screen name="orders/[id]" options={{ ...pushed, title: t('order.title') }} />
        <Stack.Screen name="handover" options={{ ...sheet, title: t('handover.title') }} />
        <Stack.Screen name="dispute/new" options={{ ...sheet, title: t('dispute.openTitle') }} />
        <Stack.Screen name="dispute/[id]" options={{ ...pushed, title: t('dispute.title') }} />
        <Stack.Screen name="payouts" options={{ ...pushed, title: t('payouts.title') }} />
        {/* M3: yard sales (host) and RSVPs */}
        <Stack.Screen name="my-yard-sales/index" options={{ ...pushed, title: t('myYardSales.title') }} />
        <Stack.Screen name="my-yard-sales/new" options={{ ...pushed, title: t('myYardSales.new') }} />
        <Stack.Screen name="my-yard-sales/[id]" options={{ ...pushed, title: t('myYardSales.one') }} />
        <Stack.Screen name="my-yard-sales/edit/[id]" options={{ ...pushed, title: t('yardSale.host.edit') }} />
        <Stack.Screen name="my-yard-sales/attach" options={{ ...sheet, title: t('yardSale.attach.title') }} />
        <Stack.Screen name="rsvps" options={{ ...pushed, title: t('rsvps.title') }} />
        {/* M4: table bookings (seller) and organizers */}
        <Stack.Screen name="bookings/index" options={{ ...pushed, title: t('bookings.title') }} />
        <Stack.Screen name="bookings/[id]" options={{ ...pushed, title: t('booking.title') }} />
        <Stack.Screen name="organizer/index" options={{ ...pushed, title: t('organizer.title') }} />
        <Stack.Screen name="organizer/[id]" options={{ ...pushed, title: t('popUp.one') }} />
        <Stack.Screen name="organizer/check-in" options={{ ...pushed, title: t('organizer.checkIn') }} />
        <Stack.Screen name="organizer/apply" options={{ ...pushed, title: t('apply.title') }} />
        {/* M5: verification, storefronts, follows, stalls */}
        <Stack.Screen name="verification" options={{ ...pushed, title: t('verification.title') }} />
        <Stack.Screen name="my-storefront" options={{ ...pushed, title: t('storefront.mine') }} />
        <Stack.Screen name="following" options={{ ...pushed, title: t('following.title') }} />
        <Stack.Screen name="stalls/index" options={{ ...pushed, title: t('stalls.title') }} />
        <Stack.Screen name="stalls/[id]" options={{ ...pushed, title: t('stall.title') }} />
        <Stack.Screen name="organizer/market/[id]" options={{ ...pushed, title: t('market.one') }} />
        {/* M6a signed-in routes · shell */}
        <Stack.Screen name="post" options={{ ...pushed, title: t('sell.heading') }} />
        {/* M6a signed-in routes · A */}

        {/* M6a signed-in routes · B */}
        <Stack.Screen name="review/[id]" options={{ ...pushed, title: t('review.leave') }} />

        {/* M6a signed-in routes · C */}
        <Stack.Screen name="settings/profile" options={{ ...pushed, title: t('settings.editProfile') }} />
        <Stack.Screen name="settings/notifications" options={{ ...pushed, title: t('settings.notifications') }} />

        {/* M6a signed-in routes · D */}

        {/* M6a signed-in routes · E */}
      </Stack.Protected>
    </Stack>
  );

  return (
    <BrowseProvider>
      {statusBar}
      <FavoritesProvider>
        <RealtimeProvider>
          <CartProvider>{stack}</CartProvider>
        </RealtimeProvider>
      </FavoritesProvider>
    </BrowseProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider>
          <ThemeProvider>
            <RootNavigator />
          </ThemeProvider>
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
