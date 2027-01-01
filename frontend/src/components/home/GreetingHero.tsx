import { LinearGradient } from 'expo-linear-gradient';
import { MoonStar, Sun, Sunrise, Sunset } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, G, Path, Pattern, Rect } from 'react-native-svg';

import { Layout, LightPalette, Radii, Space, Typography } from '@/constants/designTokens';
import { greeting } from '@/lib/format';

const ART_SIZE = 104;

/** Sunrise, sun, sunset or moon, to match the greeting. */
function TimeIcon() {
  const hour = new Date().getHours();
  const props = { size: 14, color: LightPalette.accentSun, strokeWidth: 2.4 };
  if (hour >= 5 && hour < 12) return <Sunrise {...props} />;
  if (hour >= 12 && hour < 17) return <Sun {...props} />;
  if (hour >= 17 && hour < 20) return <Sunset {...props} />;
  return <MoonStar {...props} />;
}

/** Four-point sparkle. */
function sparkle(cx: number, cy: number, r: number) {
  return `M${cx},${cy - r} Q${cx},${cy} ${cx + r},${cy} Q${cx},${cy} ${cx},${cy + r} Q${cx},${cy} ${cx - r},${cy} Q${cx},${cy} ${cx},${cy - r} Z`;
}

/** A fanned stack of fresh prints (the front one a photo page), with a few sparkles. */
function HeroArt() {
  const y = useSharedValue(0);
  useEffect(() => {
    const ease = Easing.inOut(Easing.quad);
    y.set(withRepeat(withSequence(withTiming(-5, { duration: 1800, easing: ease }), withTiming(0, { duration: 1800, easing: ease })), -1));
  }, [y]);
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <Animated.View style={float} accessible={false}>
      <Svg width={ART_SIZE} height={ART_SIZE} viewBox="0 0 120 120">
        <G transform="rotate(-13 60 64)">
          <Rect x={30} y={22} width={60} height={80} rx={8} fill={LightPalette.surface} fillOpacity={0.16} stroke={LightPalette.surface} strokeOpacity={0.35} strokeWidth={1.2} />
        </G>
        <G transform="rotate(10 60 64)">
          <Rect x={30} y={22} width={60} height={80} rx={8} fill={LightPalette.primarySoft} fillOpacity={0.6} />
        </G>
        <Path d="M37,22 H74 L90,38 V95 A7,7 0 0 1 83,102 H37 A7,7 0 0 1 30,95 V29 A7,7 0 0 1 37,22 Z" fill={LightPalette.surface} />
        <Path d="M74,22 L90,38 H78 A4,4 0 0 1 74,34 Z" fill={LightPalette.cta} />
        <Rect x={38} y={34} width={26} height={6} rx={3} fill={LightPalette.primaryBright} />
        <Rect x={38} y={46} width={42} height={4} rx={2} fill={LightPalette.borderStrong} />
        <Rect x={38} y={54} width={34} height={4} rx={2} fill={LightPalette.borderStrong} />
        <Rect x={38} y={64} width={42} height={28} rx={4} fill={LightPalette.primarySoft} />
        <Path d="M38,92 L50,77 L58,85 L65,79 L80,92 Z" fill={LightPalette.heroGlow} />
        <Rect x={69} y={68} width={6} height={6} rx={3} fill={LightPalette.accentSun} />
        <Path d={sparkle(14, 34, 7)} fill={LightPalette.surface} />
        <Path d={sparkle(106, 94, 6)} fill={LightPalette.surface} fillOpacity={0.8} />
        <Path d={sparkle(102, 16, 4)} fill={LightPalette.accentSun} />
      </Svg>
    </Animated.View>
  );
}

/** Faint print-grid texture, like a cutting mat. */
function GridTexture() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="ezHeroGrid" patternUnits="userSpaceOnUse" width={22} height={22}>
          <Path d="M22 0 H0 V22" fill="none" stroke={LightPalette.surface} strokeOpacity={0.07} strokeWidth={1} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#ezHeroGrid)" />
    </Svg>
  );
}

/**
 * Home's greeting as a brand hero: the one indigo gradient on the screen (UI_GUIDELINES §3), so it
 * reads as "start here" and never blends into the service cards below it. Brand art: the same colours in
 * light and dark mode, so it uses `LightPalette` directly.
 */
export function GreetingHero({ name, intro }: { name?: string; intro: boolean }) {
  return (
    <Animated.View entering={FadeInDown.springify()} style={styles.wrap}>
      <LinearGradient
        colors={[LightPalette.primaryBright, LightPalette.primary, LightPalette.primaryDeep]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}>
        <GridTexture />
        <View style={styles.ring} pointerEvents="none" />
        <View style={styles.row}>
          <View style={styles.text}>
            <View style={styles.chip}>
              <TimeIcon />
              <Text style={styles.chipText} numberOfLines={1}>
                {greeting()}
                {name ? `, ${name}` : ''}
              </Text>
            </View>
            <Text style={styles.title} accessibilityRole="header">
              What are we printing today?
            </Text>
          </View>
          <HeroArt />
        </View>
        {/* First-timers get the whole offer in one line; regulars already know it. */}
        {intro ? <Text style={styles.line}>Documents, photos, stickers and shop prints, at your door within 24 hours.</Text> : null}
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Layout.screenPadding, paddingTop: Space.xs },
  hero: { borderRadius: Radii.lg, padding: Space.lg, paddingRight: Space.md, overflow: 'hidden', gap: Space.sm },
  ring: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: LightPalette.onBrandBorder,
    right: -70,
    top: -120,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  text: { flex: 1, gap: Space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Space.xs + 2,
    paddingHorizontal: Space.sm + 2,
    paddingVertical: Space.xs,
    borderRadius: Radii.pill,
    backgroundColor: LightPalette.onBrandGlass,
    borderWidth: 1,
    borderColor: LightPalette.onBrandBorder,
    maxWidth: '100%',
  },
  chipText: { ...Typography.label, color: LightPalette.textInverse, flexShrink: 1 },
  title: { ...Typography.heroTitle, color: LightPalette.textInverse },
  line: { ...Typography.caption, fontFamily: Typography.body.fontFamily, color: LightPalette.inverseMuted, paddingRight: Space.sm },
});
