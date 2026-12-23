import { Redirect } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Fonts, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';

/** Entry gate: branded splash while the saved session is restored, then route. */
export default function Index() {
  const { status } = useAuth();
  const [minTimeDone, setMinTimeDone] = useState(false);
  const scale = useSharedValue(0.6);
  const float = useSharedValue(0);

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
    scale.set(withSpring(1, Motion.gentleSpring));
    float.set(
      withDelay(
        400,
        withRepeat(withSequence(withTiming(-6, { duration: 700, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.quad) })), -1)
      )
    );
    const t = setTimeout(() => setMinTimeDone(true), 650);
    return () => clearTimeout(t);
  }, [float, scale]);

  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }, { translateY: float.get() }],
  }));

  // Guest-first (AGENTS.md §7): everyone lands on home to browse services, upload and see live
  // prices. Sign-in is asked for only at checkout, never as a wall on first open.
  if (status !== 'loading' && minTimeDone) {
    return <Redirect href="/(tabs)" />;
  }

  return (
    <View style={styles.container}>
      <View style={styles.glow} />
      <Animated.View style={[styles.logo, logoStyle]}>
        <Text style={styles.logoGlyph}>e</Text>
      </Animated.View>
      <Animated.Text entering={FadeIn.delay(200)} style={styles.word}>
        EzPrint
      </Animated.Text>
      <Animated.Text entering={FadeIn.delay(400)} style={styles.tag}>
        Printed tonight. At your door tomorrow.
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.primary, alignItems: 'center', justifyContent: 'center', gap: Space.md },
  glow: {
    position: 'absolute',
    width: 420,
    height: 420,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.primaryBright,
    top: -120,
    right: -160,
  },
  logo: {
    width: 84,
    height: 84,
    borderRadius: Radii.xl,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: { color: Palette.primary, fontSize: 52, lineHeight: 60, fontFamily: Fonts.extrabold },
  word: { ...Typography.display, color: Palette.textInverse },
  tag: { ...Typography.body, color: Palette.inverseMuted },
});
