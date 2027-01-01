import { router } from 'expo-router';
import { ChevronDown, Clock3, MapPin, MapPinOff, PauseCircle, UserRound, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { LabelIcon } from '@/components/order/AddressFormSheet';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { shortAddress, useDelivery } from '@/context/DeliveryContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { initials } from '@/lib/format';

type Status = { label: string; icon: LucideIcon; fg: string; bg: string };

/** One short, literally-true status per delivery state. "By tomorrow" = the 24-hour promise. */
const useStatuses = createStyles(({ Palette }): Record<'ok' | 'outside' | 'paused' | 'no_pin', Status> => ({
  ok: { label: 'By tomorrow', icon: Clock3, fg: Palette.slaSuccess, bg: Palette.slaSoft },
  outside: { label: 'Not here yet', icon: MapPinOff, fg: Palette.error, bg: Palette.errorSoft },
  paused: { label: 'Paused', icon: PauseCircle, fg: Palette.error, bg: Palette.errorSoft },
  no_pin: { label: 'Pin needed', icon: MapPin, fg: Palette.error, bg: Palette.errorSoft },
}));

function StatusPill({ status }: { status: Status }) {
  const styles = useStyles();
  const Icon = status.icon;
  return (
    <View style={[styles.pill, { backgroundColor: status.bg }]}>
      <Icon size={12} color={status.fg} strokeWidth={2.6} />
      <Text style={[styles.pillText, { color: status.fg }]} numberOfLines={1}>
        {status.label}
      </Text>
    </View>
  );
}

/** Swiggy-style header: the address name in bold, the address under it, one status pill. */
export function LocationHeader({ onPressLocation }: { onPressLocation: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { user, status } = useAuth();
  const { addresses, selected, delivery } = useDelivery();
  const statuses = useStatuses();
  const loading = status === 'loading' || (status === 'authed' && addresses === null);

  let title: string;
  let line: string;
  let pill: Status | null = null;
  if (status !== 'authed') {
    title = 'Set delivery address';
    line = 'Sign in to save your address';
  } else if (!selected) {
    title = 'Add delivery address';
    line = 'Pin your doorstep on the map';
  } else {
    title = selected.label;
    line = shortAddress(selected);
    pill = statuses[selected.serviceable ? 'ok' : (delivery?.reason ?? 'no_pin')];
  }

  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityLabel={selected ? `Delivering to ${selected.label}, ${line}. ${pill?.label ?? ''}. Change address` : 'Choose a delivery address'}
        onPress={onPressLocation}
        style={styles.location}
        scaleTo={0.98}>
        <View style={styles.icon}>
          {selected ? (
            <LabelIcon label={selected.label} size={18} color={Palette.primaryBright} strokeWidth={2.4} />
          ) : (
            <MapPin size={18} color={Palette.primaryBright} strokeWidth={2.4} />
          )}
        </View>
        <View style={styles.text}>
          {loading ? (
            <>
              <Skeleton width={110} height={14} />
              <Skeleton width={180} height={10} style={{ marginTop: Space.xs + 2 }} />
            </>
          ) : (
            <>
              <View style={styles.titleRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
                <ChevronDown size={16} color={Palette.textPrimary} strokeWidth={2.8} />
                {pill ? <StatusPill status={pill} /> : null}
              </View>
              <Text style={styles.line} numberOfLines={1}>
                {line}
              </Text>
            </>
          )}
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
          <UserRound size={20} color={Palette.primaryInk} strokeWidth={2.2} />
        )}
      </PressableScale>
    </View>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Space.sm,
    paddingBottom: Space.md,
  },
  location: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: Layout.minTouchTarget },
  icon: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: Space.xxs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  title: { ...Typography.sectionTitle, fontFamily: Fonts.extrabold, color: Palette.textPrimary, flexShrink: 1 },
  line: { ...Typography.label, fontFamily: Fonts.medium, color: Palette.textMuted },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    marginLeft: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs + 1,
    borderRadius: Radii.pill,
    flexShrink: 0,
  },
  pillText: { ...Typography.caption, fontFamily: Fonts.bold },
  avatar: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Typography.cardTitle, fontFamily: Fonts.extrabold, color: Palette.primaryInk },
}));
