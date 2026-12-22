import { Check, ChevronRight, Clock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';

import { StatusBadge } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import {
  ORDER_STEPS,
  STEP_LABELS,
  countdown,
  formatDateTime,
  isActiveOrder,
  rupees,
} from '@/lib/format';
import type { Order } from '@/services/api';

/** Live 24-hour SLA countdown with tabular digits so they never jitter. */
export function SlaCountdown({ deadline, compact = false }: { deadline: string; compact?: boolean }) {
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
      <Text style={[styles.slaText, compact && styles.slaTextCompact, Typography.tabularNums, { color: late ? Palette.error : Palette.slaSuccess }]}>
        {late ? `Running late · ${countdown(ms)}` : `${countdown(ms)} left`}
      </Text>
    </View>
  );
}

export function OrderCard({ order, index, onPress }: { order: Order; index: number; onPress: () => void }) {
  const v = visualFor(order.service_slug);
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
            <Text style={styles.payNow}>Complete payment →</Text>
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

function Step({ label, done, current, index }: { label: string; done: boolean; current: boolean; index: number }) {
  const scale = useSharedValue(0.4);
  useEffect(() => {
    scale.set(withDelay(index * 90, withSpring(1, Motion.gentleSpring)));
  }, [index, scale]);
  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <View style={styles.step}>
      <Animated.View
        style={[
          styles.stepDot,
          done && styles.stepDone,
          current && styles.stepCurrent,
          dotStyle,
        ]}>
        {done ? <Check size={12} color={Palette.textInverse} strokeWidth={3.5} /> : null}
      </Animated.View>
      <Text style={[styles.stepLabel, (done || current) && styles.stepLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Placed → Confirmed → Printing → On the way → Delivered */
export function OrderProgress({ status }: { status: string }) {
  const current = ORDER_STEPS.indexOf(status as (typeof ORDER_STEPS)[number]);
  const width = useSharedValue(0);
  const ratio = current <= 0 ? 0 : current / (ORDER_STEPS.length - 1);
  useEffect(() => {
    width.set(withDelay(200, withSpring(ratio, Motion.gentleSpring)));
  }, [ratio, width]);
  const barStyle = useAnimatedStyle(() => ({ width: `${width.get() * 100}%` }));

  return (
    <View style={styles.progress}>
      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, barStyle]} />
      </View>
      <View style={styles.steps}>
        {ORDER_STEPS.map((step, i) => (
          <Step
            key={step}
            index={i}
            label={STEP_LABELS[step]}
            done={i < current || (status === 'delivered' && i === current)}
            current={i === current && status !== 'delivered'}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  slaTextCompact: { fontSize: 11 },
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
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
  payNow: { ...Typography.caption, color: Palette.cta, fontFamily: Fonts.extrabold },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: Palette.surfaceSubtle },
  fill: { height: 3, backgroundColor: Palette.primaryBright, borderTopRightRadius: Radii.pill, borderBottomRightRadius: Radii.pill },
  progress: { paddingTop: Space.xs },
  progressTrack: {
    position: 'absolute',
    top: Space.xs + 10,
    left: '10%',
    right: '10%',
    height: 3,
    backgroundColor: Palette.border,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  progressFill: { height: 3, backgroundColor: Palette.primaryBright },
  steps: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: Space.xs + 2 },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    borderWidth: 2,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDone: { backgroundColor: Palette.primaryBright, borderColor: Palette.primaryBright },
  stepCurrent: { borderColor: Palette.primaryBright, borderWidth: 6 },
  stepLabel: { ...Typography.micro, color: Palette.textMuted, fontFamily: Fonts.semibold },
  stepLabelActive: { color: Palette.textPrimary, fontFamily: Fonts.extrabold },
});
