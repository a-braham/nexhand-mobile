/**
 * Light / Dark / System (D7).
 *
 * - The choice is `User.theme` for members (saved with `PATCH /v1/me { theme }`, so it follows them to every
 *   device) and a device value for guests. The device value is also kept for members, so the first frame
 *   after a cold start already has the right colours.
 * - "System" follows the phone through `useColorScheme`.
 * - Components read colours with `useTheme().colors`, or build styles with `makeStyles((c) => ({ … }))`.
 */
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider as NavigationThemeProvider,
  type Theme as NavigationTheme,
} from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { StyleSheet, useColorScheme } from 'react-native';

import { DarkColors, LightColors, type ThemeColors } from '@/constants/theme';

import { useAuth } from './auth';
import { readDeviceValue, writeDeviceValue } from './storage';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ColorScheme = 'light' | 'dark';

export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'system'];

const DEVICE_KEY = 'nexhand.theme';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

type ThemeState = {
  /** What the member or guest chose. */
  preference: ThemePreference;
  /** What is shown now. */
  scheme: ColorScheme;
  colors: ThemeColors;
  /** False until the device value has been read (keep the splash up until then). */
  ready: boolean;
  setPreference: (preference: ThemePreference) => Promise<void>;
};

const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { user, updateMe } = useAuth();
  const [local, setLocal] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    readDeviceValue(DEVICE_KEY).then((stored) => {
      if (cancelled) return;
      if (isThemePreference(stored)) setLocal(stored);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // A member's saved choice wins (while a change is being saved, the new choice); remember it on this
  // device for the next cold start.
  const [pending, setPending] = useState<ThemePreference | null>(null);
  const memberTheme = isThemePreference(user?.theme) ? user.theme : null;
  const preference: ThemePreference = user ? (pending ?? memberTheme ?? local) : local;
  useEffect(() => {
    if (memberTheme) writeDeviceValue(DEVICE_KEY, memberTheme);
  }, [memberTheme]);

  const scheme: ColorScheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const colors = scheme === 'dark' ? DarkColors : LightColors;

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.canvas).catch(() => undefined);
  }, [colors]);

  const userId = user?.id;
  const setPreference = useCallback(
    async (next: ThemePreference) => {
      setLocal(next);
      await writeDeviceValue(DEVICE_KEY, next);
      if (!userId) return;
      setPending(next);
      try {
        await updateMe({ theme: next });
      } finally {
        setPending(null);
      }
    },
    [userId, updateMe]
  );

  const value = useMemo<ThemeState>(
    () => ({ preference, scheme, colors, ready, setPreference }),
    [preference, scheme, colors, ready, setPreference]
  );

  const navigationTheme = useMemo<NavigationTheme>(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: scheme === 'dark',
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.canvas,
        card: colors.surface,
        text: colors.ink,
        border: colors.border,
        notification: colors.accent,
      },
    };
  }, [scheme, colors]);

  return (
    <ThemeContext.Provider value={value}>
      <NavigationThemeProvider value={navigationTheme}>{children}</NavigationThemeProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeState {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}

/** Shorthand for `useTheme().colors`. */
export function useColors(): ThemeColors {
  return useTheme().colors;
}

/**
 * Themed `StyleSheet.create`: `const useStyles = makeStyles((c) => ({ box: { backgroundColor: c.surface } }))`,
 * then `const styles = useStyles()` inside the component. One sheet per colour set, built on first use.
 */
type StyleInput = Parameters<typeof StyleSheet.create>[0];

export function makeStyles<S extends StyleInput>(factory: (c: ThemeColors) => S): () => Readonly<S> {
  const cache = new Map<ThemeColors, Readonly<S>>();
  return function useStyles() {
    const { colors } = useTheme();
    const cached = cache.get(colors);
    if (cached) return cached;
    const sheet = StyleSheet.create(factory(colors));
    cache.set(colors, sheet);
    return sheet;
  };
}
