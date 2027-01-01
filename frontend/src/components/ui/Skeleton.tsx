import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Motion, Radii } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';

interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Layout-matched shimmer block (skeletonBase → skeletonHighlight, 1300ms sweep). */
export function Skeleton({ width = '100%', height = 14, radius = Radii.xs, style }: SkeletonProps) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const [layoutWidth, setLayoutWidth] = useState(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(
      withRepeat(withTiming(1, { duration: Motion.shimmerDurationMs, easing: Easing.linear }), -1)
    );
  }, [progress]);

  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: -layoutWidth + progress.get() * layoutWidth * 2 }],
  }));

  return (
    <View
      onLayout={(e) => setLayoutWidth(e.nativeEvent.layout.width)}
      style={[styles.base, { width, height, borderRadius: radius }, style]}>
      {layoutWidth > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, sweep]}>
          <LinearGradient
            colors={[Palette.skeletonBase, Palette.skeletonHighlight, Palette.skeletonBase]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  base: {
    backgroundColor: Palette.skeletonBase,
    overflow: 'hidden',
  },
}));
