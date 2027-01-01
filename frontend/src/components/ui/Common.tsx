import { router } from 'expo-router';
import { ChevronLeft, RefreshCw, WifiOff } from 'lucide-react-native';
import { useEffect, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { ORDER_STATUS, type OrderStatus } from '@/lib/format';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Pulsing dot used for the "24-HR SLA ACTIVE" indicator. */
export function PulseDot({ color: override, size = 8 }: { color?: string; size?: number }) {
  const { Palette } = useTheme();
  const color = override ?? Palette.slaSuccess;
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.set(
      withRepeat(
        withTiming(1, { duration: Motion.slaPulseDurationMs, easing: Easing.out(Easing.quad) }),
        -1
      )
    );
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.get()),
    transform: [{ scale: 1 + pulse.get() * 1.8 }],
  }));
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { borderRadius: size, backgroundColor: color }, ring]}
      />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const meta = ORDER_STATUS[status as OrderStatus] ?? ORDER_STATUS.awaiting_payment;
  return (
    <View style={[styles.badge, { backgroundColor: Palette[meta.soft] }]}>
      <View style={[styles.badgeDot, { backgroundColor: Palette[meta.color] }]} />
      <Text style={[styles.badgeText, { color: Palette[meta.color] }]}>{meta.label}</Text>
    </View>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  right,
  onBack,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.header}>
      <PressableScale
        accessibilityLabel="Go back"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={styles.back}
        scaleTo={0.9}>
        <ChevronLeft size={22} color={Palette.textPrimary} strokeWidth={2.5} />
      </PressableScale>
      <View style={styles.headerText}>
        <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  actionLabel,
  onAction,
  style,
}: {
  icon: IconType;
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <Animated.View entering={FadeInDown.springify()} style={[styles.empty, style]}>
      <View style={styles.emptyIcon}>
        <Icon size={30} color={Palette.primaryBright} strokeWidth={2} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={styles.emptyAction} />
      ) : null}
    </Animated.View>
  );
}

/**
 * A load that failed: what happened, how to fix it, and one way to try again. Never a dead end
 * and never a raw server message as the headline. Defaults to the "can't reach us" case.
 */
export function ErrorState({
  icon: Icon = WifiOff,
  title = 'Can’t reach EzPrint',
  text = 'Check your internet connection and try again.',
  onRetry,
  retryLabel = 'Try again',
  style,
}: {
  icon?: IconType;
  title?: string;
  text?: string;
  onRetry?: () => void;
  retryLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(Motion.fastTransitionMs)} style={[styles.card, styles.errorState, style]} accessibilityRole="alert">
      <View style={styles.errorIcon}>
        <Icon size={24} color={Palette.textSecondary} strokeWidth={2.2} />
      </View>
      <Text style={styles.errorTitle}>{title}</Text>
      <Text style={styles.errorText}>{text}</Text>
      {onRetry ? (
        <Button
          label={retryLabel}
          variant="ghost"
          size="md"
          icon={<RefreshCw size={16} color={Palette.primaryInk} strokeWidth={2.4} />}
          onPress={onRetry}
          style={styles.errorAction}
        />
      ) : null}
    </Animated.View>
  );
}

/** Inline error the user must act on (wrong code, bad password). Announced to screen readers. */
export function ErrorNote({ message }: { message: string }) {
  const styles = useStyles();
  if (!message) return null;
  return (
    <Animated.View entering={FadeIn.duration(Motion.fastTransitionMs)} style={styles.errorBox} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.errorBoxText}>{message}</Text>
    </Animated.View>
  );
}

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {action}
    </View>
  );
}

/** White card: the one surface style for every card in the app (1px border, faint shadow). */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Quiet sentence-case heading at the top of a card ("Deliver to", "Bill details"). */
export function CardLabel({ children, right }: { children: string; right?: ReactNode }) {
  const styles = useStyles();
  if (!right) return <Text style={styles.cardLabel}>{children}</Text>;
  return (
    <View style={styles.cardLabelRow}>
      <Text style={styles.cardLabel}>{children}</Text>
      {right}
    </View>
  );
}

/** Small indigo chips for chosen print options ("Colour", "Double-sided", "2 copies"). */
export function ChipList({ labels }: { labels: string[] }) {
  const styles = useStyles();
  if (!labels.length) return null;
  return (
    <View style={styles.chips}>
      {labels.map((label, i) => (
        <Text key={`${i}-${label}`} style={styles.chip}>
          {label}
        </Text>
      ))}
    </View>
  );
}

/**
 * Swiggy-style sticky bottom bar (price on the left, one primary action on the right), always
 * in the thumb zone. Screens pad their scroll content by `Layout.stickyCheckoutBarHeight`.
 */
export function StickyBar({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>{children}</View>;
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.pill,
    alignSelf: 'flex-start',
  },
  badgeDot: { width: 6, height: 6, borderRadius: Radii.pill },
  badgeText: { ...Typography.micro },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Layout.screenPadding,
    paddingVertical: Space.sm,
    backgroundColor: Palette.canvas,
  },
  back: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.md,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  headerTitle: { ...Typography.sectionTitle, color: Palette.textPrimary },
  headerSubtitle: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  empty: { alignItems: 'center', paddingVertical: Space.section, paddingHorizontal: Space.xxl, gap: Space.sm },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: Radii.xl,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.sm,
  },
  emptyTitle: { ...Typography.sectionTitle, color: Palette.textPrimary, textAlign: 'center' },
  emptyText: { ...Typography.body, color: Palette.textMuted, textAlign: 'center', maxWidth: 300 },
  emptyAction: { marginTop: Space.md, alignSelf: 'stretch' },
  errorState: { alignItems: 'center', gap: Space.xs, paddingVertical: Space.xxl },
  errorIcon: {
    width: 52,
    height: 52,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.sm,
  },
  errorTitle: { ...Typography.cardTitle, color: Palette.textPrimary, textAlign: 'center' },
  errorText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center', maxWidth: 300 },
  errorAction: { marginTop: Space.md },
  errorBox: { backgroundColor: Palette.errorSoft, paddingVertical: Space.sm + 2, paddingHorizontal: Space.md, borderRadius: Radii.sm },
  errorBoxText: { ...Typography.label, color: Palette.error },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.md,
  },
  sectionTitle: { ...Typography.sectionTitle, color: Palette.textPrimary },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: Space.lg,
    ...Elevation.card,
  },
  cardLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  cardLabel: { ...Typography.label, color: Palette.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: {
    ...Typography.caption,
    color: Palette.primaryInk,
    backgroundColor: Palette.primarySoft,
    paddingHorizontal: Space.sm + 2,
    paddingVertical: Space.xs,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: Layout.stickyCheckoutBarHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Space.md,
    backgroundColor: Palette.surface,
    ...Elevation.stickyBar,
  },
}));
