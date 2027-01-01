import { Eye, EyeOff } from 'lucide-react-native';
import { forwardRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';

type Props = ComponentProps<typeof TextInput> & {
  label: string;
  error?: string | null;
  hint?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Renders a Show/Hide eye toggle and manages secureTextEntry. */
  password?: boolean;
};

export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, error, hint, leading, trailing, password = false, onFocus, onBlur, style, ...input },
  ref
) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const ring = useAnimatedStyle(() => ({
    borderColor: withTiming(
      error ? Palette.error : focused ? Palette.primaryBright : Palette.border,
      { duration: Motion.fastTransitionMs }
    ),
    backgroundColor: withTiming(focused ? Palette.surface : Palette.canvas, {
      duration: Motion.fastTransitionMs,
    }),
  }));

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Animated.View style={[styles.wrap, ring]}>
        {leading}
        <TextInput
          ref={ref}
          placeholderTextColor={Palette.textMuted}
          style={[styles.input, style]}
          secureTextEntry={password && !revealed}
          autoCapitalize={password ? 'none' : input.autoCapitalize}
          autoCorrect={password ? false : input.autoCorrect}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...input}
        />
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            hitSlop={Space.md}
            onPress={() => setRevealed((v) => !v)}
            style={styles.eye}>
            {revealed ? (
              <EyeOff size={20} color={Palette.textMuted} />
            ) : (
              <Eye size={20} color={Palette.textMuted} />
            )}
          </Pressable>
        ) : (
          trailing
        )}
      </Animated.View>
      {error ? (
        <Animated.Text entering={FadeIn.duration(Motion.fastTransitionMs)} style={styles.error}>
          {error}
        </Animated.Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
});

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  field: { gap: Space.xs },
  label: { ...Typography.label, color: Palette.textSecondary },
  wrap: {
    minHeight: Layout.buttonHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    borderWidth: 1.5,
    borderRadius: Radii.md,
    paddingHorizontal: Space.md,
  },
  input: {
    ...Typography.body,
    flex: 1,
    minHeight: Layout.minTouchTarget,
    color: Palette.textPrimary,
    paddingVertical: Space.sm,
  },
  eye: { padding: Space.xs },
  error: { ...Typography.caption, color: Palette.error },
  hint: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
}));
