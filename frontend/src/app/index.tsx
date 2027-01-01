import { Redirect } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { LogoTile } from '@/components/ui/BrandLogo';
import { Fonts, LightPalette, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { api } from '@/services/api';

/** Same size the native splash draws the logo at (splash-icon.png × imageWidth), so nothing jumps. */
const LOGO_SIZE = 84;

/**
 * Launch sequence, in the spirit of quick-commerce apps:
 *   1. Indigo brand splash with the EzPrint logo, held for `Motion.brandHoldMs` (1s).
 *   2. A calm white screen, "Everything you need to print, delivered at your doorstep", while the
 *      saved session is restored and the catalogue is fetched (so home paints fully, no skeletons).
 *   3. Home. Guest-first (AGENTS.md §7): sign-in is asked for only at checkout.
 */
export default function Index() {
  const styles = useStyles();
  const { status } = useAuth();
  const { scheme } = useTheme();
  const [brandDone, setBrandDone] = useState(false);
  const [loaderMinDone, setLoaderMinDone] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const markScale = useSharedValue(0.94);
  const loader = useSharedValue(0); // 0 = brand splash, 1 = white loading screen

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
    markScale.set(withSpring(1, Motion.gentleSpring));

    // Fetch home's catalogue behind the splash. A slow network never traps anyone here: after
    // `launchLoaderMaxMs` we move on and home shows its own skeletons.
    let cancelled = false;
    const cap = new Promise((resolve) => setTimeout(resolve, Motion.brandHoldMs + Motion.launchLoaderMaxMs));
    void Promise.race([api.services().catch(() => undefined), cap]).then(() => {
      if (!cancelled) setDataReady(true);
    });

    const hold = setTimeout(() => {
      setBrandDone(true);
      loader.set(withTiming(1, { duration: 280 }));
    }, Motion.brandHoldMs);
    const min = setTimeout(() => setLoaderMinDone(true), Motion.brandHoldMs + Motion.launchLoaderMinMs);
    return () => {
      cancelled = true;
      clearTimeout(hold);
      clearTimeout(min);
    };
  }, [loader, markScale]);

  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: markScale.get() }] }));
  const loaderStyle = useAnimatedStyle(() => ({ opacity: loader.get() }));
  const taglineStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(loader.get(), [0, 1], [Space.sm, 0]) }],
  }));

  if (brandDone && loaderMinDone && dataReady && status !== 'loading') {
    return <Redirect href="/(tabs)" />;
  }

  return (
    <View style={styles.container}>
      <StatusBar style={brandDone && scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.ringLarge} pointerEvents="none" />
      <View style={styles.ringSmall} pointerEvents="none" />

      <View style={styles.center}>
        <Animated.View style={markStyle}>
          <LogoTile size={LOGO_SIZE} />
        </Animated.View>
      </View>
      {/* Below the logo, absolutely placed so the logo stays exactly where the native splash left it. */}
      <View style={styles.wordmark} pointerEvents="none">
        <Animated.Text entering={FadeIn.delay(150)} style={styles.word}>
          EzPrint
        </Animated.Text>
        <Animated.Text entering={FadeIn.delay(320)} style={styles.tag}>
          Printed tonight. At your door tomorrow.
        </Animated.Text>
      </View>

      <Animated.View style={[styles.loader, loaderStyle]} pointerEvents="none">
        <Animated.Text style={[styles.loaderText, taglineStyle]} accessibilityLiveRegion="polite">
          Everything you need to print,{'\n'}delivered at your doorstep
        </Animated.Text>
      </Animated.View>
    </View>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  container: { flex: 1, backgroundColor: LightPalette.primary },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ringLarge: {
    position: 'absolute',
    width: 520,
    height: 520,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.onBrandBorder,
    top: -220,
    right: -240,
  },
  ringSmall: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.onBrandBorder,
    top: -130,
    right: -150,
  },
  wordmark: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: LOGO_SIZE / 2 + Space.xxl,
    alignItems: 'center',
    gap: Space.xs,
  },
  word: { ...Typography.display, color: Palette.textInverse },
  tag: { ...Typography.body, color: Palette.inverseMuted },
  loader: {
    ...StyleSheet.absoluteFill,
    // Entering animations give the wordmark its own layer on web; keep the loader above it.
    zIndex: 1,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Space.section,
  },
  // Blinkit-style: one quiet line, regular weight, muted, centred. Nothing spins.
  loaderText: { ...Typography.title, fontFamily: Fonts.regular, letterSpacing: 0, lineHeight: 28, color: Palette.textMuted, textAlign: 'center' },
}));
