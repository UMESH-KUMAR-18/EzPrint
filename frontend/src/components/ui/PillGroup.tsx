import { Check } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';

interface PillGroupProps {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; hint?: string | null }[];
  accessibilityLabel?: string;
}

/** Pill toggles instead of dropdowns (Light haptic per HapticsPolicy.pillToggle). */
export function PillGroup({ value, onChange, options, accessibilityLabel }: PillGroupProps) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.hint ? `${option.label}, ${option.hint}` : option.label}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            hapticKind={selected ? 'none' : 'pill'}
            style={[styles.pill, selected && styles.pillSelected]}>
            <View style={styles.labelRow}>
              {selected ? (
                <Animated.View entering={ZoomIn.springify()} style={styles.check}>
                  <Check size={11} color={Palette.textInverse} strokeWidth={3.5} />
                </Animated.View>
              ) : null}
              <Text style={[styles.label, selected && styles.labelSelected]}>{option.label}</Text>
            </View>
            {option.hint ? (
              <Text style={[styles.hint, selected && styles.hintSelected]} numberOfLines={1}>
                {option.hint}
              </Text>
            ) : null}
          </PressableScale>
        );
      })}
    </View>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  pill: {
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.sm,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    borderColor: Palette.border,
    backgroundColor: Palette.surface,
    justifyContent: 'center',
    flexGrow: 1,
    flexBasis: 90,
  },
  pillSelected: { borderColor: Palette.primaryBright, backgroundColor: Palette.primarySoft },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  check: {
    width: 16,
    height: 16,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  labelSelected: { color: Palette.primaryInk },
  hint: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
  hintSelected: { color: Palette.primaryBright },
}));
