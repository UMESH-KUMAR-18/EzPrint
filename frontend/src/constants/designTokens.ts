import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * EzPrint Single Source of Truth — "Swiggy Cobalt" Design System
 *
 * Tailored for Gen-Z / student quick-commerce UX (Zepto, Blinkit, Swiggy feel):
 * high-contrast Electric Indigo brand authority paired with high-energy Coral CTAs,
 * Mint Emerald strictly for 24-Hour SLA verification, crisp 1px borders, and 60fps motion.
 */
export const Palette = {
  // Brand & Conversion Accents
  primary: '#3730A3', // Electric Indigo — header highlights, selected state, brand authority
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

  // Dark Mode Surfaces (System dark theme support)
  darkCanvas: '#0B0F1A',
  darkSurface: '#131A2B',
  darkSurfaceSubtle: '#1D263B',
  darkBorder: '#28334E',

  // Text Hierarchy
  textPrimary: '#1E1B4B', // Deep indigo-slate ink for headlines, prices, and page counts
  textSecondary: '#475569',
  textMuted: '#64748B', // Hints, subtitles, secondary metadata
  textInverse: '#FFFFFF',
  darkTextPrimary: '#F8FAFC',
  darkTextMuted: '#94A3B8',

  // Semantic Status Tokens (Strictly Reserved)
  slaSuccess: '#059669', // ONLY for "24h SLA Active", verified pin code, delivered state
  slaSoft: '#D1FAE5',
  printingAmber: '#D97706', // Printing in progress / active job badge
  printingSoft: '#FEF3C7',
  error: '#DC2626', // Unsupported pin code / upload failure / validation errors
  errorSoft: '#FEE2E2',

  // Skeleton Shimmer Stops
  skeletonBase: '#E2E8F0',
  skeletonHighlight: '#F8FAFC',
  darkSkeletonBase: '#1E293B',
  darkSkeletonHighlight: '#334155',
} as const;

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

export const Typography = {
  tabularNums: { fontVariant: ['tabular-nums'] } as TextStyle,
  heroTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  } as TextStyle,
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.2,
  } as TextStyle,
  cardTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  } as TextStyle,
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  } as TextStyle,
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  } as TextStyle,
  micro: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
  } as TextStyle,
} as const;

export const Elevation = {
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
} as const;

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
  pressScale: 0.97,
  shimmerDurationMs: 1300,
  slaPulseDurationMs: 1800,
  fastTransitionMs: 180,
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
  stickyCheckoutBarHeight: 74,
  maxContentWidth: 800,
} as const;

export const DesignTokens = {
  name: 'Swiggy Cobalt',
  palette: Palette,
  space: Space,
  radii: Radii,
  typography: Typography,
  elevation: Elevation,
  motion: Motion,
  haptics: HapticsPolicy,
  layout: Layout,
} as const;
