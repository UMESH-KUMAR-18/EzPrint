import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { ORDER_STATUS, type OrderStatus } from '@/lib/format';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Pulsing dot used for the "24-HR SLA ACTIVE" indicator. */
export function PulseDot({ color = Palette.slaSuccess, size = 8 }: { color?: string; size?: number }) {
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
  const meta = ORDER_STATUS[status as OrderStatus] ?? ORDER_STATUS.awaiting_payment;
  return (
    <View style={[styles.badge, { backgroundColor: meta.soft }]}>
      <View style={[styles.badgeDot, { backgroundColor: meta.color }]} />
      <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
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
        <Text style={styles.headerTitle} numberOfLines={1}>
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

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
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
  badgeText: { ...Typography.micro, fontSize: 11 },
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
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Space.lg,
  },
});
