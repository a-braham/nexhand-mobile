/** Nexhand colours and spacing. Light theme only. */
export const Colors = {
  brand: '#0F766E',
  brandDark: '#115E59',
  brandSoft: '#CCFBF1',
  text: '#0F172A',
  textSecondary: '#64748B',
  background: '#FFFFFF',
  surface: '#F1F5F9',
  border: '#E2E8F0',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  info: '#1D4ED8',
  infoSoft: '#DBEAFE',
  overlay: 'rgba(15, 23, 42, 0.45)',
  white: '#FFFFFF',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  pill: 999,
} as const;
