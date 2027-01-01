import { type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';

type Variant = 'cta' | 'brand' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: ReactNode;
  trailing?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  size?: 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const useButtonColors = createStyles(({ Palette }): Record<Variant, { bg: string; fg: string; border?: string }> => ({
  cta: { bg: Palette.cta, fg: Palette.ctaText },
  brand: { bg: Palette.primary, fg: Palette.textInverse },
  secondary: { bg: Palette.surface, fg: Palette.textPrimary, border: Palette.border },
  ghost: { bg: Palette.primarySoft, fg: Palette.primaryInk },
  danger: { bg: Palette.errorSoft, fg: Palette.error },
}));

export function Button({
  label,
  onPress,
  variant = 'cta',
  icon,
  trailing,
  loading = false,
  disabled = false,
  size = 'lg',
  style,
  accessibilityLabel,
}: ButtonProps) {
  const { Elevation } = useTheme();
  const colors = useButtonColors()[variant];
  const inactive = disabled || loading;
  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      hapticKind={variant === 'cta' ? 'cta' : 'pill'}
      onPress={onPress}
      style={[
        styles.base,
        size === 'lg' ? styles.lg : styles.md,
        { backgroundColor: colors.bg },
        colors.border ? { borderWidth: 1, borderColor: colors.border } : null,
        variant === 'cta' && !inactive ? Elevation.ctaGlow : null,
        inactive && styles.disabled,
        style,
      ]}>
      {loading ? <ActivityIndicator color={colors.fg} size="small" /> : icon}
      <Text style={[styles.label, size === 'md' && styles.labelMd, { color: colors.fg }]} numberOfLines={1}>
        {label}
      </Text>
      {trailing && !loading ? <View>{trailing}</View> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
    borderRadius: Radii.md,
    paddingHorizontal: Space.xl,
  },
  lg: { minHeight: Layout.buttonHeight },
  md: { minHeight: Layout.minTouchTarget, borderRadius: Radii.sm, paddingHorizontal: Space.lg },
  disabled: { opacity: 0.5 },
  label: { ...Typography.button },
  labelMd: { ...Typography.buttonSm },
});
