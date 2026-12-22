/**
 * Compatibility bridge wrapping EzPrint's single source of truth (`designTokens.ts`)
 * for Expo template components. Prefer importing directly from `@/constants/designTokens`.
 */

import '@/global.css';

import { Platform } from 'react-native';

import { Fonts as BrandFonts, Layout, Palette } from '@/constants/designTokens';

export const Colors = {
  light: {
    text: Palette.textPrimary,
    background: Palette.canvas,
    backgroundElement: Palette.surface,
    backgroundSelected: Palette.primarySoft,
    textSecondary: Palette.textMuted,
  },
  dark: {
    text: Palette.darkTextPrimary,
    background: Palette.darkCanvas,
    backgroundElement: Palette.darkSurface,
    backgroundSelected: Palette.darkSurfaceSubtle,
    textSecondary: Palette.darkTextMuted,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Brand typeface (Plus Jakarta Sans) — see `Fonts` in designTokens.ts. */
export const Fonts = {
  sans: BrandFonts.regular,
  sansMedium: BrandFonts.medium,
  sansBold: BrandFonts.bold,
  mono: Platform.select({ ios: 'ui-monospace', default: 'monospace' }),
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = Layout.maxContentWidth;
