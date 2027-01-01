import { X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Fraction of the screen height the sheet may grow to (default 0.9). */
  maxHeightRatio?: number;
  scrollable?: boolean;
}

/**
 * Swiggy/Zepto-style slide-up sheet: springs in with `Motion.sheetSpring`, drag the handle
 * (or anywhere on the header) down to dismiss, tap the scrim to close.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxHeightRatio = 0.9,
  scrollable = true,
}: BottomSheetProps) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardState((s) => s.isVisible);
  const [mounted, setMounted] = useState(visible);
  const translateY = useSharedValue(height);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      translateY.set(height);
      translateY.set(withSpring(0, Motion.sheetSpring));
    } else if (mounted) {
      translateY.set(
        withTiming(height, { duration: 220, easing: Easing.in(Easing.quad) }, (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        })
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, height]);

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onUpdate: (event) => {
      'worklet';
      translateY.set(Math.max(0, event.translationY));
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.translationY > 120 || event.velocityY > 900) {
        scheduleOnRN(onClose);
      } else {
        translateY.set(withSpring(0, Motion.sheetSpring));
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, height * 0.6], [1, 0], 'clamp'),
  }));

  if (!mounted) return null;

  const Body = scrollable ? ScrollView : View;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
          <Pressable accessibilityLabel="Close" style={styles.fill} onPress={onClose} />
        </Animated.View>
        {/* Same on iOS and Android: the sheet rides on top of the keyboard and shrinks to the space
            left above it (its body scrolls), so the focused field is never hidden or gapped. */}
        <KeyboardAvoidingView behavior="padding" style={[styles.container, { paddingTop: insets.top + Space.sm }]} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.sheet,
              { maxHeight: height * maxHeightRatio, paddingBottom: keyboardOpen ? Space.md : Math.max(insets.bottom, Space.lg) },
              sheetStyle,
            ]}>
            <GestureDetector gesture={pan}>
              <View style={styles.header}>
                <View style={styles.handle} />
                {title ? (
                  <View style={styles.titleRow}>
                    <View style={styles.titleText}>
                      <Text style={styles.title}>{title}</Text>
                      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Close"
                      hitSlop={Space.sm}
                      onPress={onClose}
                      style={styles.close}>
                      <X size={18} color={Palette.textSecondary} strokeWidth={2.5} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            <Body
              {...(scrollable
                ? {
                    keyboardShouldPersistTaps: 'handled' as const,
                    showsVerticalScrollIndicator: false,
                    contentContainerStyle: styles.body,
                  }
                : { style: styles.body })}>
              {children}
            </Body>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: Palette.scrim },
  container: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    flexShrink: 1,
    backgroundColor: Palette.surface,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    width: '100%',
    maxWidth: Layout.maxContentWidth,
    alignSelf: 'center',
  },
  header: { paddingTop: Space.sm, paddingHorizontal: Space.xl },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: Radii.pill,
    backgroundColor: Palette.border,
    marginBottom: Space.md,
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, marginBottom: Space.sm },
  titleText: { flex: 1 },
  title: { ...Typography.title, color: Palette.textPrimary },
  subtitle: { ...Typography.body, color: Palette.textMuted, marginTop: Space.xxs },
  close: {
    width: 32,
    height: 32,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: Space.xl, paddingTop: Space.sm, paddingBottom: Space.md, gap: Space.md },
  footer: { paddingHorizontal: Space.xl, paddingTop: Space.md },
}));
