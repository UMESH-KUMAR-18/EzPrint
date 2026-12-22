import { CircleCheck, MapPin, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useLocation } from '@/context/LocationContext';
import { haptic } from '@/lib/haptics';
import type { PinCodeCheckResult } from '@/services/api';

/** Verify / switch delivery pin code. Unsupported areas get a friendly "expanding soon" state. */
export function PinCodeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { pin, setPin } = useLocation();
  const [value, setValue] = useState(pin ?? '');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<PinCodeCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shake = useSharedValue(0);

  // Reset the form each time the sheet opens (state adjusted during render, not in an effect).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setValue(pin ?? '');
      setResult(null);
      setError(null);
    }
  }

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  async function verify(code = value) {
    if (!/^[1-9][0-9]{5}$/.test(code)) {
      setError('Enter a valid 6-digit pin code.');
      haptic.error();
      shake.set(withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 50 }),
        withTiming(-6, { duration: 50 }), withTiming(0, { duration: 50 })));
      return;
    }
    setError(null);
    setChecking(true);
    setResult(null);
    try {
      const res = await setPin(code);
      setResult(res);
      if (res.serviceable) {
        haptic.success();
        setTimeout(onClose, 900);
      } else {
        haptic.error();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check this pin code.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Where should we deliver?"
      subtitle="We print and deliver within 24 hours in live areas.">
      <Animated.View style={[styles.inputWrap, error && styles.inputError, shakeStyle]}>
        <MapPin size={20} color={Palette.primaryBright} />
        <TextInput
          autoFocus
          accessibilityLabel="Delivery pin code"
          keyboardType="number-pad"
          maxLength={6}
          placeholder="Enter 6-digit pin code"
          placeholderTextColor={Palette.textMuted}
          value={value}
          onChangeText={(t) => {
            const digits = t.replace(/\D/g, '');
            setValue(digits);
            setError(null);
            setResult(null);
            if (digits.length === 6) void verify(digits);
          }}
          onSubmitEditing={() => void verify()}
          style={[styles.input, Typography.tabularNums]}
        />
      </Animated.View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {checking ? (
        <View style={styles.resultCard}>
          <Skeleton width={44} height={44} radius={Radii.md} />
          <View style={styles.resultText}>
            <Skeleton width="60%" height={16} />
            <Skeleton width="85%" height={12} />
          </View>
        </View>
      ) : result ? (
        <Animated.View
          entering={FadeInDown.springify()}
          style={[styles.resultCard, result.serviceable ? styles.resultOk : styles.resultSoon]}>
          <View style={[styles.resultIcon, { backgroundColor: result.serviceable ? Palette.slaSuccess : Palette.primaryBright }]}>
            {result.serviceable ? (
              <CircleCheck size={24} color={Palette.textInverse} />
            ) : (
              <Sparkles size={22} color={Palette.textInverse} />
            )}
          </View>
          <View style={styles.resultText}>
            <Text style={[styles.resultTitle, { color: result.serviceable ? Palette.slaSuccess : Palette.primary }]}>
              {result.serviceable
                ? `24-hr delivery is live${result.city ? ` in ${result.city}` : ''}!`
                : 'Expanding here soon'}
            </Text>
            <Text style={styles.resultBody}>
              {result.serviceable
                ? `${result.zone_name ? `${result.zone_name} · ` : ''}Order now, get prints by this time tomorrow.`
                : "We're not in this area yet, but you can still explore and we'll be here soon."}
            </Text>
          </View>
        </Animated.View>
      ) : null}

      <Button
        label={checking ? 'Checking…' : 'Check availability'}
        onPress={() => void verify()}
        loading={checking}
        disabled={value.length !== 6}
        variant="brand"
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    minHeight: Layout.minTouchTarget + Space.md,
    borderWidth: 1.5,
    borderColor: Palette.primaryBright,
    borderRadius: Radii.md,
    paddingHorizontal: Space.md,
    backgroundColor: Palette.surface,
  },
  inputError: { borderColor: Palette.error },
  input: { flex: 1, fontSize: 20, fontFamily: Fonts.extrabold, letterSpacing: 4, color: Palette.textPrimary, minHeight: Layout.minTouchTarget },
  errorText: { ...Typography.caption, color: Palette.error },
  resultCard: {
    flexDirection: 'row',
    gap: Space.md,
    alignItems: 'center',
    padding: Space.lg,
    borderRadius: Radii.lg,
    backgroundColor: Palette.canvas,
  },
  resultOk: { backgroundColor: Palette.slaSoft },
  resultSoon: { backgroundColor: Palette.primarySoft },
  resultIcon: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  resultText: { flex: 1, gap: Space.xs },
  resultTitle: { ...Typography.cardTitle },
  resultBody: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium },
});
