import { LinearGradient } from 'expo-linear-gradient';
import { CircleCheck, Clock3, MapPinned, MapPinOff, Navigation, RefreshCw } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import type { Address, DeliveryCheck } from '@/services/api';

const PILL = {
  ok: { label: '24-hr delivery', icon: CircleCheck, bg: Palette.slaSoft, fg: Palette.slaSuccess },
  outside: { label: 'Not delivering here yet', icon: MapPinOff, bg: Palette.surfaceSubtle, fg: Palette.textSecondary },
  paused: { label: 'Orders paused', icon: Clock3, bg: Palette.surfaceSubtle, fg: Palette.textSecondary },
  no_pin: { label: 'Pin needed', icon: MapPinned, bg: Palette.primarySoft, fg: Palette.primary },
} as const;

/** Compact delivery status for address rows and the map picker. */
export function DeliveryPill({ delivery }: { delivery?: DeliveryCheck | null }) {
  const p = PILL[delivery?.reason ?? 'no_pin'];
  const Icon = p.icon;
  return (
    <View style={[styles.pill, { backgroundColor: p.bg }]}>
      <Icon size={13} color={p.fg} strokeWidth={2.4} />
      <Text style={[styles.pillText, { color: p.fg }]}>{p.label}</Text>
    </View>
  );
}

const ALERT_ICON = { outside: MapPinOff, paused: Clock3, no_pin: MapPinned, ok: CircleCheck } as const;

/**
 * Friendly, on-brand notice under the address when we can't deliver to it. It never dead-ends:
 * the customer can switch address (or pin it), and keeps browsing and checking prices.
 */
export function DeliveryAlert({
  address,
  delivery,
  onChange,
  onPin,
  compact = false,
}: {
  address: Address;
  delivery: DeliveryCheck;
  onChange: () => void;
  onPin?: () => void;
  compact?: boolean;
}) {
  const Icon = ALERT_ICON[delivery.reason];
  return (
    <Animated.View entering={FadeInDown.springify()} style={styles.wrap}>
      <LinearGradient colors={[Palette.primary, Palette.primaryDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, compact && styles.cardCompact]}>
        <View style={styles.glow} pointerEvents="none" />
        <View style={styles.row}>
          <View style={styles.iconChip}>
            <Icon size={22} color={Palette.textInverse} strokeWidth={2.2} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.kicker} numberOfLines={1}>
              DELIVERING TO {address.label.toUpperCase()}
            </Text>
            <Text style={styles.title}>{delivery.title}</Text>
            {!compact ? <Text style={styles.message}>{delivery.message}</Text> : null}
          </View>
        </View>
        <View style={styles.actions}>
          {delivery.reason === 'no_pin' && onPin ? (
            <PressableScale accessibilityRole="button" onPress={onPin} style={[styles.btn, styles.btnSolid]}>
              <Navigation size={15} color={Palette.primary} strokeWidth={2.6} />
              <Text style={styles.btnSolidText}>Pin on map</Text>
            </PressableScale>
          ) : null}
          <PressableScale
            accessibilityRole="button"
            onPress={onChange}
            style={[styles.btn, delivery.reason === 'no_pin' && onPin ? styles.btnGlass : styles.btnSolid]}>
            <RefreshCw size={15} color={delivery.reason === 'no_pin' && onPin ? Palette.textInverse : Palette.primary} strokeWidth={2.6} />
            <Text style={delivery.reason === 'no_pin' && onPin ? styles.btnGlassText : styles.btnSolidText}>Change address</Text>
          </PressableScale>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, alignSelf: 'flex-start', paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.pill },
  pillText: { ...Typography.caption },
  wrap: { borderRadius: Radii.xl, overflow: 'hidden' },
  card: { padding: Space.lg, gap: Space.md, overflow: 'hidden' },
  cardCompact: { padding: Space.md, gap: Space.sm },
  glow: { position: 'absolute', width: 180, height: 180, borderRadius: Radii.pill, right: -60, top: -80, backgroundColor: Palette.onBrandGlass },
  row: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  iconChip: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: Palette.onBrandGlass, borderWidth: 1, borderColor: Palette.onBrandBorder },
  kicker: { ...Typography.micro, color: Palette.inverseMuted, letterSpacing: 0.8 },
  title: { ...Typography.cardTitle, color: Palette.textInverse, marginTop: Space.xxs },
  message: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.inverseMuted, marginTop: Space.xxs },
  actions: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 40, paddingHorizontal: Space.md, borderRadius: Radii.pill },
  btnSolid: { backgroundColor: Palette.surface },
  btnSolidText: { ...Typography.label, color: Palette.primary },
  btnGlass: { backgroundColor: Palette.onBrandGlass, borderWidth: 1, borderColor: Palette.onBrandBorder },
  btnGlassText: { ...Typography.label, color: Palette.textInverse },
});
