import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { LightPalette } from '@/constants/designTokens';

// Brand colours only, so the celebration still reads as EzPrint rather than a rainbow.
const COLORS = [LightPalette.primaryBright, LightPalette.primary, LightPalette.heroGlow, LightPalette.cta, LightPalette.slaSuccess];

function Piece({ index, width, height }: { index: number; width: number; height: number }) {
  const progress = useSharedValue(0);
  // Deterministic pseudo-random spread so renders are stable.
  const seed = Math.sin(index * 12.9898) * 43758.5453;
  const rand = seed - Math.floor(seed);
  const startX = width / 2 + (rand - 0.5) * 60;
  const drift = (rand - 0.5) * width * 1.1;
  const spin = (rand > 0.5 ? 1 : -1) * (360 + rand * 540);
  const size = 6 + (index % 3) * 3;

  useEffect(() => {
    progress.set(withDelay(index * 12, withTiming(1, { duration: 1800 + rand * 900, easing: Easing.out(Easing.cubic) })));
  }, [index, progress, rand]);

  const style = useAnimatedStyle(() => {
    const t = progress.get();
    return {
      opacity: t < 0.85 ? 1 : (1 - t) / 0.15,
      transform: [
        { translateX: startX + drift * t },
        { translateY: -40 + (height * 0.75) * t * t - 160 * Math.sin(Math.PI * t) },
        { rotate: `${spin * t}deg` },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.piece,
        { width: size, height: size * (index % 2 ? 1.8 : 1), backgroundColor: COLORS[index % COLORS.length], borderRadius: index % 4 === 0 ? size : 2 },
        style,
      ]}
    />
  );
}

/** One-shot celebratory burst for payment success. */
export function Confetti({ count = 36 }: { count?: number }) {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: count }, (_, i) => (
        <Piece key={i} index={i} width={width} height={height} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  piece: { position: 'absolute', top: 0, left: 0 },
});
