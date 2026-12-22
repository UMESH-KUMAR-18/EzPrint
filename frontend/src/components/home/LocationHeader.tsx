import { router } from 'expo-router';
import { ChevronDown, MapPin, UserRound } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { PulseDot } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Layout, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { initials } from '@/lib/format';

/** Zepto/Blinkit-style sticky header: active pin code + pulsing 24-HR SLA indicator. */
export function LocationHeader({ onPressLocation }: { onPressLocation: () => void }) {
  const { pin, check } = useLocation();
  const { user, status } = useAuth();
  const live = Boolean(check?.serviceable);

  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityLabel={pin ? `Delivering to ${pin}. Change pin code` : 'Set delivery pin code'}
        onPress={onPressLocation}
        style={styles.location}
        scaleTo={0.98}>
        <View style={styles.pinIcon}>
          <MapPin size={18} color={Palette.primaryBright} strokeWidth={2.5} />
        </View>
        <View style={styles.locationText}>
          <View style={styles.slaRow}>
            {pin ? (
              live ? (
                <>
                  <PulseDot />
                  <Text style={[styles.sla, { color: Palette.slaSuccess }]}>24-HR SLA ACTIVE</Text>
                </>
              ) : (
                <Text style={[styles.sla, { color: Palette.primaryBright }]}>EXPANDING HERE SOON</Text>
              )
            ) : (
              <Text style={[styles.sla, { color: Palette.cta }]}>SET YOUR LOCATION</Text>
            )}
          </View>
          <View style={styles.pinRow}>
            <Text style={[styles.pin, Typography.tabularNums]} numberOfLines={1}>
              {pin ? `${pin}${check?.city ? ` · ${check.zone_name || check.city}` : ''}` : 'Check delivery in your area'}
            </Text>
            <ChevronDown size={16} color={Palette.textPrimary} strokeWidth={2.8} />
          </View>
        </View>
      </PressableScale>
      <PressableScale
        accessibilityLabel={status === 'authed' ? 'Open profile' : 'Sign in'}
        onPress={() => router.push(status === 'authed' ? '/profile' : '/auth')}
        style={styles.avatar}
        scaleTo={0.9}>
        {status === 'authed' ? (
          <Text style={styles.avatarText}>{initials(user?.full_name, user?.email)}</Text>
        ) : (
          <UserRound size={20} color={Palette.textInverse} strokeWidth={2.2} />
        )}
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Layout.screenPadding,
    paddingVertical: Space.sm,
  },
  location: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: Layout.minTouchTarget },
  pinIcon: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationText: { flex: 1 },
  slaRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs + 2 },
  sla: { ...Typography.micro, letterSpacing: 0.8 },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  pin: { ...Typography.cardTitle, fontSize: 16, color: Palette.textPrimary, flexShrink: 1 },
  avatar: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Typography.cardTitle, color: Palette.textInverse },
});
