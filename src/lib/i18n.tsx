/**
 * Tiny typed i18n: English + Kinyarwanda.
 *
 * TODO(i18n): the Kinyarwanda strings are a first draft and need review by a
 * native speaker before launch.
 */
import { getLocales } from 'expo-localization';
import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';

import type { Locale } from './types';

const en = {
  'app.name': 'Nexhand',
  'app.tagline': 'Buy and sell preloved things in Kigali',

  'auth.phone.title': 'Enter your phone number',
  'auth.phone.hint': 'We will send you a 6-digit code by SMS.',
  'auth.phone.placeholder': '078 812 3456',
  'auth.phone.invalid': 'Enter a Rwandan mobile number, e.g. 078 812 3456.',
  'auth.phone.submit': 'Send code',
  'auth.code.title': 'Enter the code',
  'auth.code.sentTo': 'Sent to {phone}',
  'auth.code.devHint': 'Development code: {code}',
  'auth.code.submit': 'Verify',
  'auth.code.resend': 'Resend code',
  'auth.code.resendIn': 'Resend in {seconds}s',
  'auth.code.changeNumber': 'Change number',

  'tabs.discover': 'Discover',
  'tabs.map': 'Map',
  'tabs.sell': 'Sell',
  'tabs.orders': 'Orders',
  'tabs.profile': 'Profile',

  'discover.categories': 'Categories',
  'discover.empty': 'No categories yet.',
  'placeholder.soon': 'Coming soon',
  'placeholder.map': 'Items and events near you, on a map.',
  'placeholder.sell': 'Post an item, start a yard sale or book a pop-up table.',
  'placeholder.orders': 'Your orders, pickup codes and chats.',

  'profile.name': 'Name',
  'profile.namePlaceholder': 'Your name',
  'profile.language': 'Language',
  'profile.save': 'Save',
  'profile.saved': 'Saved',
  'profile.changePhoto': 'Change photo',
  'profile.uploading': 'Uploading…',
  'profile.logout': 'Log out',
  'profile.photoPermission': 'Allow photo access to choose a profile photo.',

  'common.retry': 'Try again',
  'common.error': 'Something went wrong.',
} as const;

export type MessageKey = keyof typeof en;

// Draft translations — needs native-speaker review.
const rw: Record<MessageKey, string> = {
  'app.name': 'Nexhand',
  'app.tagline': 'Gura kandi ugurishe ibintu byakoreshejwe i Kigali',

  'auth.phone.title': 'Andika nimero ya telefoni yawe',
  'auth.phone.hint': 'Turakoherereza kode y’imibare 6 kuri SMS.',
  'auth.phone.placeholder': '078 812 3456',
  'auth.phone.invalid': 'Andika nimero ya telefoni yo mu Rwanda, urugero 078 812 3456.',
  'auth.phone.submit': 'Ohereza kode',
  'auth.code.title': 'Andika kode',
  'auth.code.sentTo': 'Yoherejwe kuri {phone}',
  'auth.code.devHint': 'Kode y’igerageza: {code}',
  'auth.code.submit': 'Emeza',
  'auth.code.resend': 'Ongera wohereze kode',
  'auth.code.resendIn': 'Ongera wohereze mu masegonda {seconds}',
  'auth.code.changeNumber': 'Hindura nimero',

  'tabs.discover': 'Shakisha',
  'tabs.map': 'Ikarita',
  'tabs.sell': 'Gurisha',
  'tabs.orders': 'Ibyo waguze',
  'tabs.profile': 'Konti',

  'discover.categories': 'Ibyiciro',
  'discover.empty': 'Nta byiciro birahari.',
  'placeholder.soon': 'Biraza vuba',
  'placeholder.map': 'Ibintu n’ibirori biri hafi yawe, ku ikarita.',
  'placeholder.sell': 'Shyiraho ikintu, tangiza isoko ryo mu rugo cyangwa ufate ameza.',
  'placeholder.orders': 'Ibyo waguze, kode zo gufata n’ibiganiro.',

  'profile.name': 'Izina',
  'profile.namePlaceholder': 'Izina ryawe',
  'profile.language': 'Ururimi',
  'profile.save': 'Bika',
  'profile.saved': 'Byabitswe',
  'profile.changePhoto': 'Hindura ifoto',
  'profile.uploading': 'Birimo koherezwa…',
  'profile.logout': 'Sohoka',
  'profile.photoPermission': 'Emerera porogaramu kubona amafoto kugira ngo uhitemo ifoto.',

  'common.retry': 'Ongera ugerageze',
  'common.error': 'Habaye ikibazo.',
};

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, rw };

export const LOCALES: { value: Locale; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'rw', label: 'Kinyarwanda' },
];

export function deviceLocale(): Locale {
  return getLocales()[0]?.languageCode === 'rw' ? 'rw' : 'en';
}

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>) {
  const template = dictionaries[locale][key] ?? en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match
  );
}

type I18nState = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nState | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(deviceLocale);
  const t = useCallback<I18nState['t']>((key, vars) => translate(locale, key, vars), [locale]);
  const value = useMemo(() => ({ locale, setLocale, t }), [locale, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside I18nProvider');
  return context;
}
