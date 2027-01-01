import { router } from 'expo-router';
import { CircleCheck, LogIn, MapPinPlus, Plus, Settings2 } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { DeliveryPill } from '@/components/delivery/DeliveryBits';
import { labelIcon } from '@/components/order/AddressFormSheet';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { shortAddress, useDelivery } from '@/context/DeliveryContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { haptic } from '@/lib/haptics';

/** Pick which saved address we deliver to (Swiggy/Blinkit style), or add a new one on the map. */
export function AddressPickerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { status } = useAuth();
  const { addresses, selected, select } = useDelivery();

  const go = (path: '/location-picker' | '/addresses' | '/auth') => {
    onClose();
    router.push(path);
  };

  if (status !== 'authed') {
    return (
      <BottomSheet visible={visible} onClose={onClose} title="Where should we deliver?" subtitle="Sign in to save your address and check 24-hour delivery." scrollable={false}>
        <View style={styles.guest}>
          <View style={styles.guestIcon}>
            <MapPinPlus size={26} color={Palette.primaryBright} />
          </View>
          <Text style={styles.guestText}>You can keep browsing and checking prices without an account.</Text>
          <Button label="Sign in to add address" variant="brand" icon={<LogIn size={18} color={Palette.textInverse} />} onPress={() => go('/auth')} />
        </View>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Choose delivery address"
      subtitle="We check delivery for the exact pin on the map."
      footer={
        <View style={styles.footer}>
          <Button label="Add new address" variant="brand" icon={<Plus size={18} color={Palette.textInverse} strokeWidth={2.8} />} onPress={() => go('/location-picker')} />
          {addresses && addresses.length > 0 ? (
            <PressableScale onPress={() => go('/addresses')} style={styles.manage}>
              <Settings2 size={15} color={Palette.primaryInk} />
              <Text style={styles.manageText}>Manage saved addresses</Text>
            </PressableScale>
          ) : null}
        </View>
      }>
      {addresses === null ? (
        [0, 1].map((i) => (
          <View key={i} style={styles.row}>
            <Skeleton width={36} height={36} radius={Radii.sm} />
            <View style={styles.flex}>
              <Skeleton width="40%" height={14} />
              <Skeleton width="85%" height={12} style={{ marginTop: Space.xs }} />
            </View>
          </View>
        ))
      ) : addresses.length === 0 ? (
        <View style={styles.guest}>
          <View style={styles.guestIcon}>
            <MapPinPlus size={26} color={Palette.primaryBright} />
          </View>
          <Text style={styles.guestText}>No saved addresses yet. Pin your doorstep on the map. It takes a few seconds.</Text>
        </View>
      ) : (
        addresses.map((a) => {
          const Icon = labelIcon(a.label);
          const active = a.id === selected?.id;
          return (
            <PressableScale
              key={a.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => {
                haptic.pill();
                select(a.id);
                onClose();
              }}
              style={[styles.row, active && styles.rowActive]}>
              <View style={styles.icon}>
                <Icon size={18} color={Palette.primaryBright} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.label}>
                  {a.label}
                  {a.is_default ? <Text style={styles.default}>  · Default</Text> : null}
                </Text>
                <Text style={styles.addr} numberOfLines={2}>
                  {shortAddress(a)} – {a.pin_code}
                </Text>
                <DeliveryPill delivery={a.delivery} />
              </View>
              {active ? <CircleCheck size={22} color={Palette.primaryBright} /> : null}
            </PressableScale>
          );
        })
      )}
    </BottomSheet>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  flex: { flex: 1, gap: Space.xs },
  guest: { alignItems: 'center', gap: Space.md, paddingVertical: Space.md },
  guestIcon: { width: 56, height: 56, borderRadius: Radii.lg, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  guestText: { ...Typography.body, color: Palette.textSecondary, textAlign: 'center', marginBottom: Space.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, padding: Space.md, borderRadius: Radii.lg, borderWidth: 1.5, borderColor: Palette.border, minHeight: Layout.minTouchTarget },
  rowActive: { borderColor: Palette.primaryBright, backgroundColor: Palette.primarySoft },
  icon: { width: 36, height: 36, borderRadius: Radii.sm, backgroundColor: Palette.surface, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' },
  label: { ...Typography.cardTitle, color: Palette.textPrimary },
  default: { ...Typography.caption, color: Palette.textMuted },
  addr: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textSecondary },
  footer: { gap: Space.xs },
  manage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget },
  manageText: { ...Typography.label, color: Palette.primaryInk },
}));
