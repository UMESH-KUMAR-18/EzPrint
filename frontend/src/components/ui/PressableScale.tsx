import { type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Motion } from '@/constants/designTokens';
import { haptic } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Scale applied while pressed (default Motion.pressScale = 0.97). */
  scaleTo?: number;
  hapticKind?: keyof typeof haptic | 'none';
};

/** Any tappable surface: springs to `Motion.pressScale` on the UI thread with haptic feedback. */
export function PressableScale({
  children,
  style,
  scaleTo = Motion.pressScale,
  hapticKind = 'pill',
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: Props) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={(e) => {
        scale.set(withSpring(scaleTo, Motion.snappySpring));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withSpring(1, Motion.snappySpring));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (hapticKind !== 'none') haptic[hapticKind]();
        onPress?.(e);
      }}
      style={[style, animatedStyle]}
      {...rest}>
      {children}
    </AnimatedPressable>
  );
}
