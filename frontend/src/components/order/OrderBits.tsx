import { ChevronRight, Clock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { StatusBadge } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { createStyles, useTheme } from '@/context/ThemeContext';
import {
  ORDER_STEPS,
  countdown,
  formatDateTime,
  isActiveOrder,
  rupees,
} from '@/lib/format';
import type { Order } from '@/services/api';

/** Live 24-hour SLA countdown with tabular digits so they never jitter. */
export function SlaCountdown({ deadline, compact = false }: { deadline: string; compact?: boolean }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = new Date(deadline).getTime() - now;
  const late = ms < 0;
  return (
    <View style={[styles.sla, compact && styles.slaCompact, { backgroundColor: late ? Palette.errorSoft : Palette.slaSoft }]}>
      <Clock size={compact ? 12 : 14} color={late ? Palette.error : Palette.slaSuccess} strokeWidth={2.6} />
      <Text style={[styles.slaText, Typography.tabularNums, { color: late ? Palette.error : Palette.slaSuccess }]}>
        {late ? `Running late · ${countdown(ms)}` : `${countdown(ms)} left`}
      </Text>
    </View>
  );
}

export function OrderCard({ order, index, onPress }: { order: Order; index: number; onPress: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const v = visualFor(order.service_slug, Palette);
  const Icon = v.icon;
  const stepIndex = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
  const progress = order.status === 'cancelled' ? 0 : Math.max(0, stepIndex) / (ORDER_STEPS.length - 1);

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * Motion.staggerMs).springify()}>
      <PressableScale accessibilityLabel={`Order ${order.code}, ${order.service_name}`} onPress={onPress} style={styles.card} scaleTo={0.98}>
        <View style={styles.cardTop}>
          <View style={[styles.icon, { backgroundColor: v.tint }]}>
            <Icon size={22} color={v.ink} strokeWidth={2} />
          </View>
          <View style={styles.cardText}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {order.service_name}
            </Text>
            <Text style={styles.cardMeta} numberOfLines={1}>
              #{order.code} · {formatDateTime(order.created_at)}
            </Text>
          </View>
          <View style={styles.priceCol}>
            <Text style={[styles.price, Typography.tabularNums]}>{rupees(order.total_paise)}</Text>
            <ChevronRight size={16} color={Palette.textMuted} />
          </View>
        </View>
        <View style={styles.cardBottom}>
          <StatusBadge status={order.status} />
          {order.status === 'awaiting_payment' && order.payment_status === 'verifying' ? (
            <Text style={styles.verifying}>Verifying payment…</Text>
          ) : order.status === 'awaiting_payment' ? (
            <Text style={styles.payNow}>Complete payment</Text>
          ) : isActiveOrder(order.status) && order.sla_deadline ? (
            <SlaCountdown deadline={order.sla_deadline} compact />
          ) : (
            <Text style={styles.cardMeta}>{order.quote?.summary}</Text>
          )}
        </View>
        {order.status !== 'cancelled' && order.status !== 'delivered' ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(6, progress * 100)}%` }]} />
          </View>
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  sla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.md,
    paddingVertical: Space.xs + 2,
    borderRadius: Radii.pill,
    alignSelf: 'flex-start',
  },
  slaCompact: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs + 1 },
  slaText: { ...Typography.caption, fontFamily: Fonts.extrabold },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    ...Elevation.card,
    padding: Space.lg,
    gap: Space.md,
    overflow: 'hidden',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  icon: { width: 46, height: 46, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, gap: Space.xxs },
  cardTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  cardMeta: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  priceCol: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  price: { ...Typography.cardTitle, color: Palette.textPrimary },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  verifying: { ...Typography.caption, color: Palette.printingAmber },
  payNow: { ...Typography.caption, color: Palette.primaryBright, fontFamily: Fonts.bold },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: Palette.surfaceSubtle },
  fill: { height: 3, backgroundColor: Palette.primaryBright, borderTopRightRadius: Radii.pill, borderBottomRightRadius: Radii.pill },
}));
