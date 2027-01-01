import { CircleCheck, Clock3, MapPinned, MapPinOff, Navigation, RefreshCw } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import type { Address, DeliveryCheck } from '@/services/api';

const usePills = createStyles(({ Palette }) => ({
  ok: { label: '24-hr delivery', icon: CircleCheck, bg: Palette.slaSoft, fg: Palette.slaSuccess },
  outside: { label: 'Not delivering here yet', icon: MapPinOff, bg: Palette.surfaceSubtle, fg: Palette.textSecondary },
  paused: { label: 'Orders paused', icon: Clock3, bg: Palette.surfaceSubtle, fg: Palette.textSecondary },
  no_pin: { label: 'Pin needed', icon: MapPinned, bg: Palette.primarySoft, fg: Palette.primaryInk },
}));

/** Compact delivery status for address rows and the map picker. */
export function DeliveryPill({ delivery }: { delivery?: DeliveryCheck | null }) {
  const styles = useStyles();
  const p = usePills()[delivery?.reason ?? 'no_pin'];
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
  const { Palette } = useTheme();
  const styles = useStyles();
  const Icon = ALERT_ICON[delivery.reason];
  const pinFirst = delivery.reason === 'no_pin' && Boolean(onPin);
  return (
    <Animated.View entering={FadeInDown.springify()} style={[styles.card, compact && styles.cardCompact]} accessibilityRole="alert">
      <View style={styles.row}>
        <View style={styles.iconChip}>
          <Icon size={22} color={Palette.primaryBright} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.kicker} numberOfLines={1}>
            Delivering to {address.label}
          </Text>
          <Text style={styles.title}>{delivery.title}</Text>
          {!compact ? <Text style={styles.message}>{delivery.message}</Text> : null}
        </View>
      </View>
      <View style={styles.actions}>
        {pinFirst ? (
          <PressableScale accessibilityRole="button" onPress={onPin} style={[styles.btn, styles.btnSolid]}>
            <Navigation size={15} color={Palette.textInverse} strokeWidth={2.6} />
            <Text style={styles.btnSolidText}>Pin on map</Text>
          </PressableScale>
        ) : null}
        <PressableScale accessibilityRole="button" onPress={onChange} style={[styles.btn, pinFirst ? styles.btnQuiet : styles.btnSolid]}>
          <RefreshCw size={15} color={pinFirst ? Palette.primaryInk : Palette.textInverse} strokeWidth={2.6} />
          <Text style={pinFirst ? styles.btnQuietText : styles.btnSolidText}>Change address</Text>
        </PressableScale>
      </View>
    </Animated.View>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  flex: { flex: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, alignSelf: 'flex-start', paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.pill },
  pillText: { ...Typography.caption },
  card: { padding: Space.lg, gap: Space.md, borderRadius: Radii.lg, backgroundColor: Palette.surface, ...Elevation.card },
  cardCompact: { padding: Space.md, gap: Space.sm },
  row: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  iconChip: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: Palette.primarySoft },
  kicker: { ...Typography.label, color: Palette.textMuted },
  title: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.xxs },
  message: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textSecondary, marginTop: Space.xxs },
  actions: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget - Space.xs, paddingHorizontal: Space.md, borderRadius: Radii.pill },
  btnSolid: { backgroundColor: Palette.primary },
  btnSolidText: { ...Typography.label, color: Palette.textInverse },
  btnQuiet: { backgroundColor: Palette.primarySoft },
  btnQuietText: { ...Typography.label, color: Palette.primaryInk },
}));
