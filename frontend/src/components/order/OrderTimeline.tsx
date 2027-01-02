/**
 * The order's journey as connected icons. Everything shown comes from the backend: the stage is
 * `order.status`, and the times and notes are its `status_history`. Stages the backend doesn't
 * track are not listed, and a stage never looks done before the server says so.
 */
import { CircleX, ClipboardCheck, PackageCheck, Printer, ShoppingBag, Truck, type LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { Fonts, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { formatDateTime, ORDER_STEPS, STEP_LABELS } from '@/lib/format';
import type { Order } from '@/services/api';

const STEP_ICONS: Record<string, LucideIcon> = {
  awaiting_payment: ShoppingBag,
  confirmed: ClipboardCheck,
  printing: Printer,
  out_for_delivery: Truck,
  delivered: PackageCheck,
  cancelled: CircleX,
};

const STAGE_TITLES: Record<string, string> = {
  awaiting_payment: 'Order placed',
  confirmed: 'Order confirmed',
  printing: 'Printing in progress',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Order cancelled',
};

/** What happens at a stage that hasn't been reached yet, or is happening now. */
const STAGE_HINTS: Record<string, string> = {
  awaiting_payment: 'We’ve saved your order',
  confirmed: 'Once your payment is confirmed',
  printing: 'We print and pack your order',
  out_for_delivery: 'On the way to your door',
  delivered: 'Handed over to you',
};

type StageState = 'done' | 'current' | 'upcoming' | 'cancelled';

function stateOf(index: number, current: number, status: string): StageState {
  if (index < current) return 'done';
  if (index > current) return 'upcoming';
  return status === 'delivered' ? 'done' : 'current';
}

function useNodeColors(state: StageState, step: string) {
  const { Palette } = useTheme();
  if (state === 'cancelled') return { fill: Palette.errorSoft, line: Palette.error, icon: Palette.error };
  // Emerald is reserved for the delivered milestone (UI_GUIDELINES §3).
  if (state === 'done' && step === 'delivered') return { fill: Palette.slaFill, line: Palette.slaFill, icon: Palette.textInverse };
  if (state === 'done') return { fill: Palette.primarySoft, line: Palette.primaryBright, icon: Palette.primaryInk };
  if (state === 'current') return { fill: Palette.primary, line: Palette.primary, icon: Palette.textInverse };
  return { fill: Palette.surface, line: Palette.border, icon: Palette.textMuted };
}

/** Soft ring that breathes around the stage in progress. */
function Halo({ size }: { size: number }) {
  const { Palette } = useTheme();
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.set(withRepeat(withTiming(1, { duration: Motion.slaPulseDurationMs, easing: Easing.out(Easing.quad) }), -1));
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.35 * (1 - pulse.get()), transform: [{ scale: 1 + pulse.get() * 0.4 }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size, backgroundColor: Palette.primaryBright }, ring]} />;
}

function Node({ step, state, size }: { step: string; state: StageState; size: number }) {
  const colors = useNodeColors(state, step);
  const Icon = STEP_ICONS[step];
  return (
    <View style={{ width: size, height: size }}>
      {state === 'current' ? <Halo size={size} /> : null}
      <View style={[sheet.node, { width: size, height: size, backgroundColor: colors.fill, borderColor: colors.line }]}>
        <Icon size={Math.round(size * 0.5)} color={colors.icon} strokeWidth={2.2} />
      </View>
    </View>
  );
}

/** The line to the next stage. It fills, one stage after another, whenever the order moves on. */
function Connector({ filled, index, vertical }: { filled: boolean; index: number; vertical?: boolean }) {
  const { Palette } = useTheme();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withDelay(index * (Motion.timelineFillMs / 2), withTiming(filled ? 1 : 0, { duration: Motion.timelineFillMs })));
  }, [filled, index, progress]);
  const fill = useAnimatedStyle(() => (vertical ? { height: `${progress.get() * 100}%` } : { width: `${progress.get() * 100}%` }));
  return (
    <View style={[vertical ? sheet.lineV : sheet.lineH, { backgroundColor: Palette.border }]}>
      <Animated.View style={[vertical ? sheet.fillV : sheet.fillH, { backgroundColor: Palette.primaryBright }, fill]} />
    </View>
  );
}

const ROW_NODE = 30;

/** Compact, one-line version for the home card: Placed → Confirmed → Printing → On the way → Delivered. */
export function OrderProgress({ status }: { status: string }) {
  const styles = useStyles();
  const current = ORDER_STEPS.indexOf(status as (typeof ORDER_STEPS)[number]);
  return (
    <View style={styles.compact} accessible accessibilityLabel={`Order progress: ${STEP_LABELS[status] ?? status}, step ${current + 1} of ${ORDER_STEPS.length}`}>
      {ORDER_STEPS.map((step, i) => {
        const state = stateOf(i, current, status);
        return (
          <View key={step} style={styles.compactStep}>
            {i > 0 ? (
              <View style={styles.compactLine}>
                <Connector filled={i <= current} index={i - 1} />
              </View>
            ) : null}
            <Node step={step} state={state} size={ROW_NODE} />
            <Text style={[styles.compactLabel, state !== 'upcoming' && styles.compactLabelOn]} numberOfLines={1}>
              {STEP_LABELS[step]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

interface Stage {
  step: string;
  state: StageState;
  text: string | null;
}

/** The newest history entry for a stage: orders can be moved back, so a stage may appear twice. */
function entryFor(order: Order, step: string) {
  return order.status_history.filter((h) => h.status === step).at(-1);
}

function describe(order: Order, step: string): string | null {
  const entry = entryFor(order, step);
  if (!entry) return null;
  // "Order placed" under "Order placed" says nothing new.
  return entry.note && entry.note !== STAGE_TITLES[step] ? `${formatDateTime(entry.at)} · ${entry.note}` : formatDateTime(entry.at);
}

function stagesOf(order: Order): Stage[] {
  if (order.status === 'cancelled') {
    // Only what really happened, then the cancellation.
    const reached = ORDER_STEPS.filter((step) => entryFor(order, step));
    return [
      ...reached.map((step) => ({ step, state: 'done' as const, text: describe(order, step) })),
      { step: 'cancelled', state: 'cancelled', text: describe(order, 'cancelled') },
    ];
  }
  const current = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
  return ORDER_STEPS.map((step, i) => {
    const state = stateOf(i, current, order.status);
    return { step, state, text: state === 'upcoming' ? STAGE_HINTS[step] : describe(order, step) };
  });
}

function currentNote(order: Order): string | null {
  if (order.status !== 'awaiting_payment') return null;
  if (order.payment_status === 'verifying') return 'Verifying your payment';
  return order.payment_status === 'failed' ? 'The last payment didn’t go through' : 'Waiting for your payment';
}

const NODE = 40;

/** Full vertical timeline for the order page. */
export function OrderTimeline({ order }: { order: Order }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const stages = stagesOf(order);
  const note = currentNote(order);
  const spoken = { done: 'Done', current: 'In progress', upcoming: 'Not started', cancelled: 'Cancelled' };
  return (
    <View>
      {stages.map(({ step, state, text }, i) => {
        const last = i === stages.length - 1;
        const next = stages[i + 1];
        return (
          <View key={step} style={styles.row} accessible accessibilityLabel={[STAGE_TITLES[step], spoken[state], text, state === 'current' ? note : null].filter(Boolean).join('. ')}>
            <View style={styles.rail}>
              <Node step={step} state={state} size={NODE} />
              {last ? null : <Connector vertical index={i} filled={next.state !== 'upcoming'} />}
            </View>
            <View style={[styles.body, last && styles.bodyLast]}>
              <Text
                style={[
                  styles.title,
                  state === 'upcoming' && styles.titleUpcoming,
                  state === 'current' && styles.titleCurrent,
                  state === 'cancelled' && { color: Palette.error },
                ]}>
                {STAGE_TITLES[step]}
              </Text>
              {text ? <Text style={[styles.text, Typography.tabularNums]}>{text}</Text> : null}
              {state === 'current' && note ? <Text style={styles.note}>{note}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const sheet = StyleSheet.create({
  node: { borderRadius: Radii.pill, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  lineV: { flex: 1, width: 3, minHeight: Space.xl, overflow: 'hidden' },
  fillV: { width: '100%' },
  lineH: { height: 3, width: '100%', overflow: 'hidden' },
  fillH: { height: '100%' },
});

const useStyles = createStyles(({ Palette }) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: Space.md },
    rail: { width: NODE, alignItems: 'center' },
    body: { flex: 1, paddingTop: Space.xxs, paddingBottom: Space.xl, minHeight: NODE },
    bodyLast: { paddingBottom: 0 },
    title: { ...Typography.cardTitle, color: Palette.textPrimary },
    titleCurrent: { ...Typography.title, color: Palette.primaryInk },
    titleUpcoming: { ...Typography.bodyStrong, color: Palette.textMuted },
    text: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
    note: { ...Typography.label, color: Palette.primaryInk, marginTop: Space.xxs },

    compact: { flexDirection: 'row', paddingTop: Space.xs },
    compactStep: { flex: 1, alignItems: 'center', gap: Space.xs },
    // Runs from the previous icon's edge to this one's, behind neither.
    compactLine: { position: 'absolute', top: (ROW_NODE - 3) / 2, left: '-50%', right: '50%', paddingHorizontal: ROW_NODE / 2 },
    compactLabel: { ...Typography.micro, letterSpacing: 0, color: Palette.textMuted, fontFamily: Fonts.semibold },
    compactLabelOn: { color: Palette.textPrimary, fontFamily: Fonts.bold },
  })
);
