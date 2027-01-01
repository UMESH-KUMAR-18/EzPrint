import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, { ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles } from '@/context/ThemeContext';

/** Six boxes over one hidden input: paste, SMS/email autofill and the number pad all just work. */
export function OtpInput({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: boolean }) {
  const styles = useStyles();
  const inputRef = useRef<TextInputInstance>(null);
  const shake = useSharedValue(0);
  const caret = useSharedValue(1);

  useEffect(() => {
    caret.set(withRepeat(withSequence(withTiming(0, { duration: 500 }), withTiming(1, { duration: 500 })), -1));
  }, [caret]);

  useEffect(() => {
    if (error) {
      shake.set(withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(6, { duration: 50 }), withTiming(0, { duration: 50 })));
    }
  }, [error, shake]);

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const caretStyle = useAnimatedStyle(() => ({ opacity: caret.get() }));

  return (
    <Pressable onPress={() => inputRef.current?.focus()} accessibilityLabel="6-digit verification code">
      <Animated.View style={[styles.otpRow, rowStyle]}>
        {Array.from({ length: 6 }, (_, i) => {
          const char = value[i];
          const active = i === value.length;
          return (
            <View key={i} style={[styles.otpBox, active && styles.otpBoxActive, char ? styles.otpBoxFilled : null, error && styles.otpBoxError]}>
              {char ? (
                <Animated.Text entering={ZoomIn.duration(140)} style={[styles.otpChar, Typography.tabularNums]}>
                  {char}
                </Animated.Text>
              ) : active ? (
                <Animated.View style={[styles.caret, caretStyle]} />
              ) : null}
            </View>
          );
        })}
      </Animated.View>
      <TextInput
        ref={inputRef}
        autoFocus
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        style={styles.hiddenInput}
        caretHidden
      />
    </Pressable>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  otpRow: { flexDirection: 'row', gap: Space.sm, justifyContent: 'space-between' },
  otpBox: {
    flex: 1,
    aspectRatio: 0.86,
    maxWidth: 56,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Palette.border,
    backgroundColor: Palette.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxActive: { borderColor: Palette.primaryBright, backgroundColor: Palette.surface, borderWidth: 2 },
  otpBoxFilled: { backgroundColor: Palette.primarySoft, borderColor: Palette.borderStrong },
  otpBoxError: { borderColor: Palette.error, backgroundColor: Palette.errorSoft },
  otpChar: { ...Typography.heroTitle, letterSpacing: 0, color: Palette.textPrimary },
  caret: { width: 2, height: 24, borderRadius: 1, backgroundColor: Palette.primaryBright },
  hiddenInput: { position: 'absolute', width: 1, height: 1, opacity: 0 },
}));
