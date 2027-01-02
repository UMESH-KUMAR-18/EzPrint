import { Tabs, type BottomTabBarProps } from 'expo-router/tabs';
import { House, LayoutGrid, ReceiptText, UserRound, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartBar } from '@/components/cart/CartBits';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { haptic } from '@/lib/haptics';

const TABS: Record<string, { label: string; icon: LucideIcon }> = {
  index: { label: 'Home', icon: House },
  services: { label: 'Services', icon: LayoutGrid },
  history: { label: 'Orders', icon: ReceiptText },
  profile: { label: 'Profile', icon: UserRound },
};

/** Where customers browse; on Orders and Profile the bar would only cover content. */
const CART_TABS = ['index', 'services'];

function TabItem({ focused, label, icon: Icon, onPress }: { focused: boolean; label: string; icon: LucideIcon; onPress: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const scale = useSharedValue(1);
  const lift = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    lift.set(withSpring(focused ? 1 : 0, Motion.snappySpring));
  }, [focused, lift]);
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() * (1 + lift.get() * 0.08) }, { translateY: -lift.get() * 1 }],
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.88, Motion.snappySpring))}
      onPressOut={() => scale.set(withSpring(1, Motion.snappySpring))}
      style={styles.item}>
      <Animated.View style={iconStyle}>
        <Icon size={Layout.iconSize} color={focused ? Palette.primaryInk : Palette.textMuted} strokeWidth={focused ? 2.6 : 2} />
      </Animated.View>
      <Text style={[styles.label, focused && styles.labelActive]}>{label}</Text>
    </Pressable>
  );
}

function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const count = state.routes.length;
  const itemWidth = width / count;

  useEffect(() => {
    x.set(withSpring(state.index * itemWidth, Motion.snappySpring));
  }, [state.index, itemWidth, x]);

  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, Space.md) }]} pointerEvents="box-none">
      {CART_TABS.includes(state.routes[state.index].name) ? <CartBar /> : null}
      <View style={styles.bar} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - Space.xs * 2)}>
        {width > 0 ? (
          <Animated.View style={[styles.pill, { width: itemWidth }, pillStyle]}>
            <View style={styles.pillInner} />
          </Animated.View>
        ) : null}
        {state.routes.map((route, index) => {
          const meta = TABS[route.name];
          if (!meta) return null;
          const focused = state.index === index;
          return (
            <TabItem
              key={route.key}
              focused={focused}
              label={meta.label}
              icon={meta.icon}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  haptic.pill();
                  navigateToTab(route.key);
                }
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { Palette } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: Palette.canvas } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="services" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: Layout.screenPadding },
  bar: {
    width: '100%',
    maxWidth: 480,
    height: Layout.tabBarHeight,
    flexDirection: 'row',
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Space.xs,
    ...Elevation.floating,
  },
  pill: { position: 'absolute', top: Space.xs, bottom: Space.xs, left: Space.xs, padding: Space.xxs },
  pillInner: { flex: 1, borderRadius: Radii.lg, backgroundColor: Palette.primarySoft },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.xxs },
  label: { ...Typography.micro, color: Palette.textMuted, fontFamily: Fonts.semibold },
  labelActive: { color: Palette.primaryInk, fontFamily: Fonts.bold },
}));
