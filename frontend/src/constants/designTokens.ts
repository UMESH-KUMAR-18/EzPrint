import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * EzPrint Single Source of Truth — "Swiggy Cobalt" Design System
 *
 * Tailored for Gen-Z / student quick-commerce UX (Zepto, Blinkit, Swiggy feel):
 * high-contrast Electric Indigo brand authority paired with high-energy Coral CTAs,
 * Mint Emerald strictly for 24-Hour SLA verification, crisp 1px borders, and 60fps motion.
 */
export const LightPalette = {
  // Brand & Conversion Accents
  primary: '#3730A3', // Electric Indigo FILL — buttons, selected chips, hero surfaces
  primaryInk: '#3730A3', // Indigo as TEXT or ICON colour (lightens in dark mode, where the fill can't be read)
  primaryBright: '#4F46E5', // Interactive indigo accent / active focus rings
  primarySoft: '#EEF2FF', // Selected pill & chip surface tint
  cta: '#EA580C', // Warm Coral — primary conversion CTA ("Pay via UPI", "Print Now")
  ctaPressed: '#C2410C', // Pressed CTA state
  ctaText: '#FFFFFF',

  // Light Mode Surfaces (Default Quick-Commerce Canvas)
  canvas: '#F4F6FB', // Cool off-white page canvas for crisp PDF/card contrast
  surface: '#FFFFFF', // Elevated cards, sticky bars, bottom sheets
  surfaceSubtle: '#ECEFF8', // Nested chips, disabled/skeleton base surface
  border: '#DCE3F5', // Subtle 1px card border (preferred over heavy drop shadows)
  borderStrong: '#C7D2FE',

  /** Dark pill that floats over content in both themes (toasts, map bubble). Pair with `textInverse`. */
  inverseSurface: '#1E1B4B',

  // Text Hierarchy
  textPrimary: '#1E1B4B', // Deep indigo-slate ink for headlines, prices, and page counts
  textSecondary: '#475569',
  textMuted: '#64748B', // Hints, subtitles, secondary metadata
  textInverse: '#FFFFFF', // Always white: text and icons on a brand, status or photo fill

  // Semantic Status Tokens (Strictly Reserved)
  slaSuccess: '#059669', // ONLY for "24h SLA Active", verified pin code, delivered state
  slaSoft: '#D1FAE5',
  slaFill: '#059669', // Solid success badge behind a white icon
  printingAmber: '#D97706', // Printing in progress / active job badge
  printingSoft: '#FEF3C7',
  printingFill: '#D97706', // Solid in-progress badge behind a white icon
  error: '#DC2626', // Unsupported pin code / upload failure / validation errors
  errorSoft: '#FEE2E2',

  // Skeleton Shimmer Stops
  skeletonBase: '#E2E8F0',
  skeletonHighlight: '#F8FAFC',

  // Overlays & glows (banners, sheets, hero art)
  scrim: 'rgba(15, 13, 46, 0.5)',
  bannerShade: 'rgba(30, 27, 75, 0.82)',
  bannerShadeClear: 'rgba(30, 27, 75, 0)',
  heroGlow: '#818CF8',
  primaryDeep: '#252081', // Bottom stop of the brand hero gradient (primary → primaryDeep)
  onBrandGlass: 'rgba(255, 255, 255, 0.10)', // Frosted chips/cards sitting on the indigo hero
  onBrandBorder: 'rgba(255, 255, 255, 0.18)',
  inverseMuted: '#C7D2FE',
  ctaSoft: '#FFEDD5',
  /** Big faded sign-off text at the bottom of home (decorative, never body copy). */
  watermark: '#C9D0EA',

  // Decorative service-tile accents (never used for status semantics)
  accentPink: '#BE185D',
  accentPinkSoft: '#FCE7F3',
  accentSky: '#0369A1',
  accentSkySoft: '#E0F2FE',
  accentViolet: '#6D28D9',
  accentVioletSoft: '#EDE9FE',
  accentSlate: '#334155',
  accentSlateSoft: '#F1F5F9',
  accentFuchsia: '#A21CAF',
  accentFuchsiaSoft: '#FAE8FF',
  accentRose: '#BE123C',
  accentRoseSoft: '#FFE4E6',
  accentCyan: '#0E7490',
  accentCyanSoft: '#CFFAFE',
  /** Time-of-day icon in the home greeting hero (decorative only). */
  accentSun: '#FBBF24',
  googleBlue: '#4285F4',
  googleRed: '#EA4335',
  googleYellow: '#FBBC05',
  googleGreen: '#34A853',
};

export type ThemePalette = typeof LightPalette;
export type ColorScheme = 'light' | 'dark';

/**
 * Dark theme: the same roles on deep navy surfaces, not an inversion. Fills that carry white text
 * (primary, cta) keep their brand colour; anything used as text, icon or line is lightened until it
 * reads on `surface`. Components never pick a palette themselves: see `createStyles` / `useTheme`.
 */
export const DarkPalette: ThemePalette = {
  ...LightPalette,
  primary: '#4F46E5',
  primaryInk: '#A5B4FC',
  primaryBright: '#818CF8',
  primarySoft: '#232A52',

  canvas: '#0B0F1A',
  surface: '#131A2B',
  surfaceSubtle: '#1D263B',
  border: '#28334E',
  borderStrong: '#3D4A75',
  inverseSurface: '#2B3655',

  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',

  slaSuccess: '#34D399',
  slaSoft: '#0F3329',
  printingAmber: '#FBBF24',
  printingSoft: '#3A2C0E',
  error: '#F87171',
  errorSoft: '#3F1D24',

  skeletonBase: '#1E293B',
  skeletonHighlight: '#334155',

  scrim: 'rgba(3, 5, 12, 0.66)',
  ctaSoft: '#43230F',
  watermark: '#2F3A5C',

  accentPink: '#F472B6',
  accentPinkSoft: '#3D1B30',
  accentSky: '#38BDF8',
  accentSkySoft: '#0F2E42',
  accentViolet: '#A78BFA',
  accentVioletSoft: '#2A2150',
  accentSlate: '#CBD5E1',
  accentSlateSoft: '#232D42',
  accentFuchsia: '#E879F9',
  accentFuchsiaSoft: '#3A1B42',
  accentRose: '#FB7185',
  accentRoseSoft: '#3F1A27',
  accentCyan: '#22D3EE',
  accentCyanSoft: '#0E3038',
};

export const Space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  section: 40,
} as const;

export const Radii = {
  xs: 8,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  sheet: 26,
  pill: 999,
} as const;

/**
 * Brand typeface: Figtree (free, Google Fonts, SIL OFL). It is the closest free match to the
 * friendly geometric sans Blinkit uses (Okra, Zomato's proprietary face, which we may not ship):
 * double-storey "a", single-storey "g", straight-tailed "y", clean round bowls.
 *
 * Each weight is its own font family. NEVER set `fontWeight` with these families: Android would
 * synthesise a smeared "fake bold" on top of the real weight. Pick a weight via `Fonts.*` instead.
 * Loaded once in `app/_layout.tsx` (`FontAssets`).
 */
export const Fonts = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  extrabold: 'Figtree_800ExtraBold',
} as const;

/**
 * Type scale (mobile), sized to match Blinkit's app: section headers 20, card titles 16, body 15,
 * small print 13. Headlines use tight leading (~1.15×) and negative tracking; body copy ~1.45×.
 * Sentence case everywhere except `micro`.
 *   amount 40 · jumbo 36 · display 30 · heroTitle 24 · title 20 · sectionTitle 20 · price 22 · cardTitle 16
 *   button 16 · buttonSm 14 · body 15 · label 13 · caption 13 · micro 11
 */
export const Typography = {
  tabularNums: { fontVariant: ['tabular-nums'] } as TextStyle,
  /** Faded sign-off at the very bottom of home only. */
  jumbo: {
    fontFamily: Fonts.extrabold,
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: -1.1,
  } as TextStyle,
  display: {
    fontFamily: Fonts.extrabold,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.8,
  } as TextStyle,
  heroTitle: {
    fontFamily: Fonts.extrabold,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.6,
  } as TextStyle,
  title: {
    fontFamily: Fonts.extrabold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.4,
  } as TextStyle,
  price: {
    fontFamily: Fonts.extrabold,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  /** The one big number on the payment screen ("₹93"). */
  amount: {
    fontFamily: Fonts.extrabold,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  sectionTitle: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.3,
  } as TextStyle,
  cardTitle: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.15,
  } as TextStyle,
  body: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    lineHeight: 22,
  } as TextStyle,
  bodyStrong: {
    fontFamily: Fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
  } as TextStyle,
  label: {
    fontFamily: Fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
  } as TextStyle,
  button: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0.1,
  } as TextStyle,
  /** Compact (`size="md"`) button labels. */
  buttonSm: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.1,
  } as TextStyle,
  caption: {
    fontFamily: Fonts.semibold,
    fontSize: 13,
    lineHeight: 17,
  } as TextStyle,
  /** Compact chips that must share one line (auth trust bar). */
  chip: {
    fontFamily: Fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
  } as TextStyle,
  micro: {
    fontFamily: Fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
  } as TextStyle,
} as const;

const buildElevation = (Palette: ThemePalette) => ({
  card: {
    borderWidth: 1,
    borderColor: Palette.border,
    ...Platform.select({
      ios: {
        shadowColor: '#1E1B4B',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
      default: {},
    }),
  } as ViewStyle,
  stickyBar: {
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    ...Platform.select({
      ios: {
        shadowColor: '#1E1B4B',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: {
        elevation: 8,
      },
      default: {},
    }),
  } as ViewStyle,
  floating: {
    ...Platform.select({
      ios: {
        shadowColor: '#1E1B4B',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.14,
        shadowRadius: 24,
      },
      android: {
        elevation: 12,
      },
      default: {
        boxShadow: '0 10px 30px rgba(30, 27, 75, 0.14)',
      },
    }),
  } as ViewStyle,
  ctaGlow: {
    ...Platform.select({
      ios: {
        shadowColor: Palette.cta,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
      },
      android: {
        elevation: 4,
      },
      default: {},
    }),
  } as ViewStyle,
});

export interface AppTheme {
  scheme: ColorScheme;
  Palette: ThemePalette;
  Elevation: ReturnType<typeof buildElevation>;
}

/** Both themes, ready-made. Read the active one with `useTheme()` (context/ThemeContext). */
export const Themes: Record<ColorScheme, AppTheme> = {
  light: { scheme: 'light', Palette: LightPalette, Elevation: buildElevation(LightPalette) },
  dark: { scheme: 'dark', Palette: DarkPalette, Elevation: buildElevation(DarkPalette) },
};

/**
 * 60fps Reanimated Motion Presets — always run interactive motion on the UI thread.
 */
export const Motion = {
  snappySpring: {
    damping: 18,
    stiffness: 240,
    mass: 0.8,
  },
  sheetSpring: {
    damping: 22,
    stiffness: 200,
    mass: 0.9,
  },
  gentleSpring: {
    damping: 14,
    stiffness: 140,
    mass: 1,
  },
  pressScale: 0.97,
  shimmerDurationMs: 1300,
  slaPulseDurationMs: 1800,
  fastTransitionMs: 180,
  staggerMs: 70,
  /** Order timeline: how long the connecting line takes to reach the next stage. */
  timelineFillMs: 420,
  /** Order page: how often an order in progress is re-checked while the page is open. */
  orderPollMs: 30000,
  bannerAutoplayMs: 4000,
  bannerResumeAfterMs: 6000,
  quoteDebounceMs: 250,
  /** Stepper press-and-hold repeat interval. */
  holdRepeatMs: 90,
  toastDurationMs: 2800,
  resendCooldownSeconds: 60,
  /** Launch: how long the indigo brand splash holds before the loading screen. */
  brandHoldMs: 1000,
  /** Launch: the white "Everything you need…" screen shows at least this long (no flash)… */
  launchLoaderMinMs: 700,
  /** …and at most this long, even if the network is slow (home has its own skeletons). */
  launchLoaderMaxMs: 4000,
} as const;

/**
 * Tactile Feedback Policy (`expo-haptics` mapping).
 */
export const HapticsPolicy = {
  pillToggle: 'light',
  stepperTick: 'selection',
  primaryCta: 'medium',
  paymentSuccess: 'success',
  validationError: 'error',
} as const;

export const Layout = {
  minTouchTarget: 44,
  /** Primary buttons & text inputs share one height so stacked forms line up. */
  buttonHeight: 52,
  /** Below this window height, auth/onboarding screens collapse decorative art to stay scroll-free. */
  compactHeight: 700,
  stickyCheckoutBarHeight: 74,
  maxContentWidth: 800,
  screenPadding: 16,
  tabBarHeight: 64,
  /** "2 items · View cart" strip above the tab bar. */
  cartBarHeight: 52,
  bannerAspectRatio: 2,
  /** Home banner coverflow: space each side of the centre banner where its neighbours peek out. */
  bannerPeek: 34,
  iconSize: 22,
} as const;

export const DesignTokens = {
  name: 'Swiggy Cobalt',
  palettes: { light: LightPalette, dark: DarkPalette },
  fonts: Fonts,
  space: Space,
  radii: Radii,
  typography: Typography,
  themes: Themes,
  motion: Motion,
  haptics: HapticsPolicy,
  layout: Layout,
} as const;
