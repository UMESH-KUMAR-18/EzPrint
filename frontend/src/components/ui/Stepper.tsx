import { Minus, Plus } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useCallback, useEffect, useRef, useState } from 'react';

import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { haptic } from '@/lib/haptics';

interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  unit?: string | null;
}

/** Press-and-hold repeat: a tick every `holdRepeatMs`, five steps a tick once held a while. */
const FAST_AFTER_TICKS = 12;

/** "1 copy" / "3 copies", "1 sheet" / "2 sheets". */
function unitWord(unit: string, value: number): string {
  if (value === 1) return unit;
  return unit === 'copy' ? 'copies' : `${unit}s`;
}

/** `+ / −` stepper with a rolling tabular number (Selection haptic per tick, hold to repeat). */
export function Stepper({ value, onChange, min, max, step = 1, label, unit }: StepperProps) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const canDec = value - step >= min;
  const canInc = value + step <= max;
  // Big quantities (50 menus, 100 stickers) shouldn't take 50 taps: holding a button repeats.
  const current = useRef(value);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    current.current = value;
  }, [value]);

  const stopRepeat = useCallback(() => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => stopRepeat, [stopRepeat]);

  const startRepeat = (sign: 1 | -1) => {
    stopRepeat();
    setDirection(sign > 0 ? 'up' : 'down');
    let ticks = 0;
    timer.current = setInterval(() => {
      ticks += 1;
      const jump = ticks > FAST_AFTER_TICKS ? step * 5 : step;
      const next = Math.min(max, Math.max(min, current.current + sign * jump));
      if (next === current.current) {
        stopRepeat();
        return;
      }
      current.current = next;
      onChange(next);
      haptic.stepper();
    }, Motion.holdRepeatMs);
  };

  return (
    <View style={styles.row}>
      <View style={styles.textCol}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.range}>
          {min}–{max}
          {max - min >= 20 ? ' · hold to go faster' : ''}
        </Text>
      </View>
      <View style={styles.control} accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value }}>
        <PressableScale
          accessibilityLabel={`Decrease ${label}`}
          disabled={!canDec}
          hapticKind="stepper"
          scaleTo={0.88}
          onPress={() => {
            setDirection('down');
            onChange(Math.max(min, value - step));
          }}
          onLongPress={() => startRepeat(-1)}
          onPressOut={stopRepeat}
          style={[styles.btn, !canDec && styles.btnDisabled]}>
          <Minus size={18} color={Palette.primaryInk} strokeWidth={2.8} />
        </PressableScale>
        <View style={styles.valueBox}>
          <Animated.Text
            key={value}
            entering={(direction === 'up' ? FadeInDown : FadeInUp).duration(160)}
            style={styles.value}>
            {value}
          </Animated.Text>
          {unit ? <Text style={styles.unit}>{unitWord(unit, value)}</Text> : null}
        </View>
        <PressableScale
          accessibilityLabel={`Increase ${label}`}
          disabled={!canInc}
          hapticKind="stepper"
          scaleTo={0.88}
          onPress={() => {
            setDirection('up');
            onChange(Math.min(max, value + step));
          }}
          onLongPress={() => startRepeat(1)}
          onPressOut={stopRepeat}
          style={[styles.btn, styles.btnPlus, !canInc && styles.btnDisabled]}>
          <Plus size={18} color={Palette.textInverse} strokeWidth={2.8} />
        </PressableScale>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  textCol: { flex: 1 },
  label: { ...Typography.cardTitle, color: Palette.textPrimary },
  range: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium, marginTop: Space.xxs },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.primarySoft,
    borderRadius: Radii.md,
    padding: Space.xs,
  },
  btn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surface,
  },
  btnPlus: { backgroundColor: Palette.primary },
  btnDisabled: { opacity: 0.35 },
  valueBox: { minWidth: 64, alignItems: 'center', overflow: 'hidden' },
  value: { ...Typography.price, color: Palette.textPrimary },
  unit: { ...Typography.micro, color: Palette.textMuted, fontFamily: Fonts.semibold },
}));
