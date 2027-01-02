import { router } from 'expo-router';
import { ChevronRight, ShoppingCart } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useCart } from '@/context/CartContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { rupees } from '@/lib/format';

const countLabel = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** "2 items · ₹81 — View cart", floating above the tab bar whenever something is in the cart. */
export function CartBar() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { items, quote, pricing } = useCart();
  if (!items.length) return null;
  const price = quote && !pricing ? rupees(quote.total) : null;
  return (
    <Animated.View entering={FadeInDown.springify()} exiting={FadeOutDown.duration(Motion.fastTransitionMs)} style={styles.barWrap}>
      <PressableScale
        accessibilityLabel={`View cart, ${countLabel(items.length)}${price ? `, ${price} including delivery` : ''}`}
        onPress={() => router.push('/cart')}
        scaleTo={0.98}
        style={styles.bar}>
        <ShoppingCart size={20} color={Palette.textInverse} strokeWidth={2.4} />
        <Text style={[styles.barText, Typography.tabularNums]} numberOfLines={1}>
          {countLabel(items.length)}
          {price ? ` · ${price}` : ''}
        </Text>
        <Text style={styles.barAction}>View cart</Text>
        <ChevronRight size={18} color={Palette.textInverse} strokeWidth={2.6} />
      </PressableScale>
    </Animated.View>
  );
}

/** Extra room at the end of a tab's scroll content, so the cart bar never covers the last row. */
export function useCartBarSpace(): number {
  return useCart().items.length ? Layout.cartBarHeight + Space.sm : 0;
}

/** Cart shortcut with a count, for screen headers. Hidden while the cart is empty. */
export function CartButton() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { items } = useCart();
  if (!items.length) return null;
  return (
    <PressableScale accessibilityLabel={`View cart, ${countLabel(items.length)}`} onPress={() => router.push('/cart')} scaleTo={0.9} style={styles.button}>
      <ShoppingCart size={20} color={Palette.textPrimary} strokeWidth={2.3} />
      <View style={styles.badge}>
        <Text style={[styles.badgeText, Typography.tabularNums]}>{items.length}</Text>
      </View>
    </PressableScale>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) =>
  StyleSheet.create({
    barWrap: { width: '100%', maxWidth: 480, marginBottom: Space.sm },
    bar: {
      height: Layout.cartBarHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.sm,
      paddingHorizontal: Space.lg,
      borderRadius: Radii.lg,
      backgroundColor: Palette.primary,
      ...Elevation.floating,
    },
    barText: { ...Typography.cardTitle, color: Palette.textInverse, flex: 1 },
    barAction: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.textInverse },
    button: {
      width: Layout.minTouchTarget,
      height: Layout.minTouchTarget,
      borderRadius: Radii.md,
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      position: 'absolute',
      top: -Space.xs,
      right: -Space.xs,
      minWidth: 20,
      height: 20,
      paddingHorizontal: Space.xs,
      borderRadius: Radii.pill,
      backgroundColor: Palette.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { ...Typography.micro, letterSpacing: 0, color: Palette.textInverse },
  })
);
