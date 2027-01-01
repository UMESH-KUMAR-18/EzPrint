import { Image, type ImageProps } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Motion } from '@/constants/designTokens';

export const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;

/**
 * One picture that fills its box: pinch, double-tap or the viewer's buttons to zoom, drag to look
 * around once zoomed. At normal size it leaves swipes to the page list behind it.
 */
export function ZoomableImage({
  source,
  width,
  height,
  zoom,
  onZoomChange,
  onLoad,
  onError,
  label,
}: {
  source: ImageProps['source'];
  /** Size of the picture itself, already fitted to the screen. */
  width: number;
  height: number;
  /** The zoom level the viewer wants; gestures report theirs through `onZoomChange`. */
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onLoad: (size: { width: number; height: number }) => void;
  onError: () => void;
  label: string;
}) {
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  useEffect(() => {
    const factor = zoom / Math.max(scale.get(), 0.01);
    scale.set(withTiming(zoom, { duration: Motion.fastTransitionMs }));
    x.set(withTiming(zoom <= 1 ? 0 : x.get() * factor, { duration: Motion.fastTransitionMs }));
    y.set(withTiming(zoom <= 1 ? 0 : y.get() * factor, { duration: Motion.fastTransitionMs }));
  }, [zoom, scale, x, y]);

  /** Keep the picture from being dragged out of view. */
  const limit = (size: number, s: number) => {
    'worklet';
    return Math.max(0, (size * s - size) / 2);
  };
  const clamp = (value: number, max: number) => {
    'worklet';
    return Math.min(max, Math.max(-max, value));
  };

  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet';
      startScale.set(scale.get());
    },
    onUpdate: (e) => {
      'worklet';
      const next = Math.min(MAX_ZOOM * 1.2, Math.max(0.8, startScale.get() * e.scale));
      scale.set(next);
      x.set(clamp(x.get(), limit(width, next)));
      y.set(clamp(y.get(), limit(height, next)));
    },
    onDeactivate: () => {
      'worklet';
      const settled = scale.get() < 1.05 ? 1 : Math.min(MAX_ZOOM, scale.get());
      scale.set(withSpring(settled, Motion.snappySpring));
      if (settled === 1) {
        x.set(withSpring(0, Motion.snappySpring));
        y.set(withSpring(0, Motion.snappySpring));
      }
      scheduleOnRN(onZoomChange, settled);
    },
  });

  const pan = usePanGesture({
    enabled: zoom > 1,
    onActivate: () => {
      'worklet';
      startX.set(x.get());
      startY.set(y.get());
    },
    onUpdate: (e) => {
      'worklet';
      x.set(clamp(startX.get() + e.translationX, limit(width, scale.get())));
      y.set(clamp(startY.get() + e.translationY, limit(height, scale.get())));
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      scheduleOnRN(onZoomChange, scale.get() > 1.05 ? 1 : DOUBLE_TAP_ZOOM);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, style]}>
        <Image
          source={source}
          style={styles.fill}
          contentFit="contain"
          // Customer files stay in memory only; nothing is written to the phone's image cache.
          cachePolicy="memory"
          transition={Motion.fastTransitionMs}
          accessibilityLabel={label}
          accessibilityIgnoresInvertColors
          onLoad={(e) => onLoad({ width: e.source.width, height: e.source.height })}
          onError={onError}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ fill: { width: '100%', height: '100%' } });
