import { StyleSheet, Text, View } from 'react-native';

import { Palette, Radii, Space, Typography } from '@/constants/designTokens';

export function passwordStrength(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ['Too short', 'Weak', 'Fair', 'Strong', 'Very strong'];
  return { score, label: pw ? labels[score] : '' };
}

/** Four-bar strength meter shown under a new-password field. */
export function PasswordMeter({ password }: { password: string }) {
  if (!password) return null;
  const { score, label } = passwordStrength(password);
  const color = score <= 1 ? Palette.error : Palette.primaryBright;
  return (
    <View style={styles.strength} accessibilityLabel={`Password strength: ${label}`}>
      <View style={styles.bars}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.bar, i < score && { backgroundColor: color }]} />
        ))}
      </View>
      <Text style={[styles.label, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strength: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginTop: -Space.sm },
  bars: { flex: 1, flexDirection: 'row', gap: Space.xs },
  bar: { flex: 1, height: 4, borderRadius: Radii.pill, backgroundColor: Palette.surfaceSubtle },
  label: { ...Typography.caption, minWidth: 76, textAlign: 'right' },
});
