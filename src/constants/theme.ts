/**
 * Nexhand design tokens (round-2 designs, shared names with nexhand-web and nexhand-dashboard).
 *
 * Light and dark sets have the same keys. Components never use raw hex: they read the active set
 * through `useTheme()` / `makeStyles()` in `src/lib/theme.tsx`.
 */
export type ThemeColors = {
  /** Page background. */
  canvas: string;
  /** Cards, sheets, headers, inputs. */
  surface: string;
  /** Segmented controls, chips, quiet buttons (design: surface-raised / muted). */
  muted: string;
  /** Primary text, the dark "All" chip. */
  ink: string;
  /** Secondary text. */
  inkMuted: string;
  /** Hairlines, card borders. */
  border: string;
  /** Main buttons, active nav, links, prices. */
  primary: string;
  /** Text on a soft primary background ("Follow", brand badges). */
  primaryStrong: string;
  /** Buyer Protection box, soft buttons. */
  primarySoft: string;
  /** Logo, deep accents. Same in both modes. */
  brand: string;
  /** The hands "x" in the logo: brand teal in light mode, accent yellow in dark mode. */
  logoMark: string;
  /** Sell (+), event badges, the "open now" banner, count badges. Text on it is `onAccent`. */
  accent: string;
  onAccent: string;
  /** Text and icons on `primary`. */
  onPrimary: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  /** Behind sheets and over photos. */
  overlay: string;
  /** Round buttons floating on photos. */
  scrim: string;
  /** Loading skeleton blocks. */
  skeleton: string;
  /** QR codes stay dark on white in both modes, so scanners can read them. */
  qrDark: string;
  qrLight: string;
  /** Initials avatars. */
  avatarBg: string;
  avatarInk: string;
};

export const LightColors: ThemeColors = {
  canvas: '#F3F6F5',
  surface: '#FFFFFF',
  muted: '#E6ECEA',
  ink: '#0E1E1B',
  inkMuted: '#5B6B67',
  border: '#E1E7E5',
  primary: '#3F8A80',
  primaryStrong: '#2C6B62',
  primarySoft: '#E3F0EC',
  brand: '#0F6E66',
  logoMark: '#0F6E66',
  accent: '#F5B700',
  onAccent: '#0E1E1B',
  onPrimary: '#FFFFFF',
  danger: '#E3562B',
  dangerSoft: '#FCE8E1',
  success: '#1E9E6A',
  successSoft: '#DDF3E9',
  warning: '#B7791F',
  warningSoft: '#FBF0DC',
  info: '#2F6FB0',
  infoSoft: '#E1ECF7',
  overlay: 'rgba(14, 30, 27, 0.45)',
  scrim: 'rgba(255, 255, 255, 0.92)',
  skeleton: '#E6ECEA',
  qrDark: '#000000',
  qrLight: '#FFFFFF',
  avatarBg: '#FDEFC4',
  avatarInk: '#7A5600',
};

export const DarkColors: ThemeColors = {
  canvas: '#0C1513',
  surface: '#15211E',
  muted: '#24332F',
  ink: '#EAF2F0',
  inkMuted: '#93A5A0',
  border: '#26352F',
  primary: '#5FB3A7',
  primaryStrong: '#8FD0C5',
  primarySoft: '#1B3A35',
  brand: '#0F6E66',
  logoMark: '#F5B700',
  accent: '#F5B700',
  onAccent: '#0E1E1B',
  onPrimary: '#FFFFFF',
  danger: '#F07A55',
  dangerSoft: '#3A211A',
  success: '#3CC48C',
  successSoft: '#163428',
  warning: '#E0A84A',
  warningSoft: '#3A2E17',
  info: '#7FB3E6',
  infoSoft: '#1B2B3C',
  overlay: 'rgba(0, 0, 0, 0.6)',
  scrim: 'rgba(12, 21, 19, 0.8)',
  skeleton: '#24332F',
  qrDark: '#000000',
  qrLight: '#FFFFFF',
  avatarBg: '#3A3218',
  avatarInk: '#F5C84A',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

/** Cards 16, inputs and buttons 12, chips and pills full. */
export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;
