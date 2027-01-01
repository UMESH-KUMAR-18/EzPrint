import { Moon, Smartphone, Sun, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme, useThemeMode, type ThemeMode } from '@/context/ThemeContext';

const MODES: { mode: ThemeMode; label: string; icon: LucideIcon }[] = [
  { mode: 'light', label: 'Light', icon: Sun },
  { mode: 'dark', label: 'Dark', icon: Moon },
  { mode: 'system', label: 'System', icon: Smartphone },
];

/** Light, dark, or follow the phone. Applies at once and is remembered. */
export function ThemeSelector() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { mode, setMode } = useThemeMode();
  return (
    <Card style={styles.card}>
      <View>
        <Text style={styles.title}>Appearance</Text>
        <Text style={styles.text}>{mode === 'system' ? 'Matches your phone’s setting' : `Always ${mode}`}</Text>
      </View>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {MODES.map(({ mode: value, label, icon: Icon }) => {
          const on = value === mode;
          return (
            <PressableScale
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label}
              hapticKind={on ? 'none' : 'pill'}
              onPress={() => setMode(value)}
              style={[styles.option, on && styles.optionOn]}>
              <Icon size={20} color={on ? Palette.primaryInk : Palette.textMuted} strokeWidth={2.2} />
              <Text style={[styles.label, on && styles.labelOn]}>{label}</Text>
            </PressableScale>
          );
        })}
      </View>
    </Card>
  );
}

const useStyles = createStyles(({ Palette }) =>
  StyleSheet.create({
    card: { gap: Space.md },
    title: { ...Typography.cardTitle, color: Palette.textPrimary },
    text: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
    row: { flexDirection: 'row', gap: Space.sm },
    option: {
      flex: 1,
      alignItems: 'center',
      gap: Space.xs,
      paddingVertical: Space.md,
      borderRadius: Radii.md,
      borderWidth: 1.5,
      borderColor: Palette.border,
      backgroundColor: Palette.surface,
    },
    optionOn: { borderColor: Palette.primaryBright, backgroundColor: Palette.primarySoft },
    label: { ...Typography.label, color: Palette.textSecondary },
    labelOn: { color: Palette.primaryInk },
  })
);
