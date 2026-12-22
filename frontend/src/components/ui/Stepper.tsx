import { Minus, Plus } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useState } from 'react';

import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Palette, Radii, Space, Typography } from '@/constants/designTokens';

interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  unit?: string | null;
}

/** `+ / −` copy stepper with a rolling tabular number (Selection haptic per tick). */
export function Stepper({ value, onChange, min, max, step = 1, label, unit }: StepperProps) {
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const canDec = value - step >= min;
  const canInc = value + step <= max;
  const unitLabel = unit ? `${unit}${value === 1 ? '' : unit.endsWith('y') ? '' : 's'}` : '';

  return (
    <View style={styles.row}>
      <View style={styles.textCol}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.range}>
          {min}–{max}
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
          style={[styles.btn, !canDec && styles.btnDisabled]}>
          <Minus size={18} color={Palette.primary} strokeWidth={2.8} />
        </PressableScale>
        <View style={styles.valueBox}>
          <Animated.Text
            key={value}
            entering={(direction === 'up' ? FadeInDown : FadeInUp).duration(160)}
            style={styles.value}>
            {value}
          </Animated.Text>
          {unitLabel ? <Text style={styles.unit}>{unit === 'copy' && value !== 1 ? 'copies' : unitLabel}</Text> : null}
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
          style={[styles.btn, styles.btnPlus, !canInc && styles.btnDisabled]}>
          <Plus size={18} color={Palette.textInverse} strokeWidth={2.8} />
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
});
