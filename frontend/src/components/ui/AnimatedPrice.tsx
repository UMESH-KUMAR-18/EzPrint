import { useEffect, useRef } from 'react';
import { type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Motion, Typography } from '@/constants/designTokens';
import { rupees } from '@/lib/format';

/** Tabular-number price that gives a tiny spring "pop" whenever the amount changes. */
export function AnimatedPrice({
  paise,
  style,
  dimmed = false,
}: {
  paise: number;
  style?: StyleProp<TextStyle>;
  dimmed?: boolean;
}) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const last = useRef(paise);

  useEffect(() => {
    if (last.current !== paise) {
      last.current = paise;
      scale.set(withSequence(withTiming(1.08, { duration: 90 }), withSpring(1, Motion.snappySpring)));
    }
  }, [paise, scale]);

  useEffect(() => {
    opacity.set(withTiming(dimmed ? 0.45 : 1, { duration: Motion.fastTransitionMs }));
  }, [dimmed, opacity]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
    opacity: opacity.get(),
  }));

  return (
    <Animated.Text style={[Typography.price, Typography.tabularNums, style, animated]}>
      {rupees(paise)}
    </Animated.Text>
  );
}
