import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CircleHelp, Clock, FileText, Image as ImageIcon, MapPin, RotateCcw, SearchX, ShieldCheck, XCircle } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BillSummary } from '@/components/order/BillSummary';
import { SlaCountdown } from '@/components/order/OrderBits';
import { OrderTimeline } from '@/components/order/OrderTimeline';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardLabel, ChipList, ErrorState, ScreenHeader, StatusBadge, StickyBar } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { ORDER_STATUS, formatDateTime, isActiveOrder, rupees, type OrderStatus } from '@/lib/format';
import { printAgain } from '@/lib/printAgain';
import { api, type Order, type OrderItem } from '@/services/api';
import { ApiError } from '@/services/auth';

/** One service of the order: its files, options and instructions. */
function OrderItemCard({ item, order }: { item: OrderItem; order: Order }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const several = order.items.length > 1;
  const v = visualFor(item.service_slug, Palette);
  const Icon = v.icon;
  return (
    <Card style={styles.gap}>
      {several ? (
        <View style={styles.itemTop}>
          <View style={[styles.itemIcon, { backgroundColor: v.tint }]}>
            <Icon size={20} color={v.ink} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.addrTitle}>{item.service_name}</Text>
            <Text style={[styles.meta, Typography.tabularNums]}>{item.summary}</Text>
          </View>
          <Text style={[styles.addrTitle, Typography.tabularNums]}>{rupees(item.subtotal)}</Text>
        </View>
      ) : (
        <CardLabel>{item.files.length === 1 ? 'File' : item.files.length ? 'Files' : 'Your options'}</CardLabel>
      )}
      {item.files.map((f) => (
        <View key={f.upload_id} style={styles.fileRow}>
          {f.content_type.startsWith('image') ? <ImageIcon size={16} color={Palette.textMuted} /> : <FileText size={16} color={Palette.textMuted} />}
          <Text style={styles.fileName} numberOfLines={1}>{f.name}</Text>
          {f.page_count ? <Text style={[styles.meta, Typography.tabularNums]}>{f.page_count} {f.page_count === 1 ? 'page' : 'pages'}</Text> : null}
        </View>
      ))}
      {order.status === 'delivered' && item.files.length ? (
        <View style={styles.deletedRow}>
          <ShieldCheck size={14} color={Palette.primaryBright} strokeWidth={2.4} />
          <Text style={styles.deletedText}>Deleted after delivery to keep them private</Text>
        </View>
      ) : null}
      <ChipList labels={item.preference_labels} />
      {item.notes ? <Text style={styles.notes}>“{item.notes}”</Text> : null}
      {several && order.status === 'delivered' ? (
        <Button
          label="Print again"
          variant="ghost"
          size="md"
          accessibilityLabel={`Print ${item.service_name} again with the same options`}
          icon={<RotateCcw size={16} color={Palette.primaryInk} strokeWidth={2.4} />}
          onPress={() => printAgain(item, order.code)}
        />
      ) : null}
    </Card>
  );
}

export default function OrderDetailScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<Order | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reordering, setReordering] = useState(false);
  // Only shown when there's no order on screen yet; a failed refresh keeps the last good copy.
  const [loadError, setLoadError] = useState<'missing' | 'offline' | null>(null);

  const load = useCallback(async () => {
    try {
      const fresh = await api.order(Number(id));
      setOrder(fresh);
      setLoadError(null);
      // The app may have been closed mid-payment: ask the server what really happened.
      if (fresh.payment?.provider === 'cashfree' && fresh.payment.configured) {
        const state = await api.verifyPayment(fresh.id).catch(() => null);
        if (state) setOrder(state.order);
      }
    } catch (e) {
      setLoadError(e instanceof ApiError && e.status === 404 ? 'missing' : 'offline');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  // While the order is moving, keep the timeline current without a manual refresh.
  const moving = order ? isActiveOrder(order.status) : false;
  useFocusEffect(
    useCallback(() => {
      if (!moving) return;
      const timer = setInterval(() => {
        if (AppState.currentState !== 'active') return;
        api.order(Number(id)).then(setOrder).catch(() => undefined);
      }, Motion.orderPollMs);
      return () => clearInterval(timer);
    }, [id, moving])
  );

  if (!order && loadError) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Order" onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/history'))} />
        <View style={styles.content}>
          {loadError === 'missing' ? (
            <ErrorState icon={SearchX} title="We couldn’t find this order" text="It may belong to another account. Your orders are all listed in the Orders tab." onRetry={() => router.replace('/(tabs)/history')} retryLabel="Go to my orders" />
          ) : (
            <ErrorState text="We couldn’t load this order. Check your connection and try again." onRetry={() => void load()} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Order" />
        <View style={styles.content}>
          <Skeleton height={170} radius={Radii.lg} />
          <Skeleton height={120} radius={Radii.lg} />
          <Skeleton height={160} radius={Radii.lg} />
        </View>
      </SafeAreaView>
    );
  }

  const v = visualFor(order.service_slug, Palette);
  const Icon = v.icon;
  const unpaid = order.status === 'awaiting_payment' && ['pending', 'failed'].includes(order.payment_status);
  const verifying = order.status === 'awaiting_payment' && order.payment_status === 'verifying';
  const a = order.address;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={`Order #${order.code}`} subtitle={`Placed ${formatDateTime(order.created_at)}`} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/history'))} />
      <ScrollView
        contentContainerStyle={[styles.content, unpaid && { paddingBottom: Layout.stickyCheckoutBarHeight + insets.bottom + Space.xxl }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={Palette.primaryInk} colors={[Palette.primaryInk]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Animated.View entering={FadeInDown.springify()}>
          <Card style={styles.statusCard}>
            <View style={styles.statusTop}>
              <View style={[styles.serviceIcon, { backgroundColor: v.tint }]}>
                <Icon size={24} color={v.ink} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.statusTitle}>{ORDER_STATUS[order.status as OrderStatus]?.label ?? order.status}</Text>
                <Text style={styles.statusSub}>{order.service_name} · {order.quote.summary}</Text>
              </View>
              <StatusBadge status={order.status} />
            </View>
            {isActiveOrder(order.status) && order.sla_deadline ? <SlaCountdown deadline={order.sla_deadline} /> : null}
            <OrderTimeline order={order} />
            {verifying ? (
              <View style={styles.verifying}>
                <Clock size={16} color={Palette.printingAmber} />
                <Text style={styles.verifyingText}>We’re verifying your UPI payment. The 24-hour clock starts once it’s confirmed.</Text>
              </View>
            ) : null}
            {order.status === 'delivered' ? <Text style={styles.delivered}>Delivered. Thanks for printing with EzPrint!</Text> : null}
          </Card>
        </Animated.View>

        {order.items.map((item, n) => (
          <Animated.View key={n} entering={FadeInDown.delay(Motion.staggerMs).springify()}>
            <OrderItemCard item={item} order={order} />
          </Animated.View>
        ))}

        <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 2).springify()}>
          <Card style={styles.gap}>
            <CardLabel>Delivering to</CardLabel>
            <View style={styles.addrRow}>
              <MapPin size={18} color={Palette.primaryBright} />
              <View style={styles.flex}>
                <Text style={styles.addrTitle}>{a.label} · {a.full_name}</Text>
                <Text style={styles.addrText}>{[a.line1, a.line2, a.landmark, a.city, a.state].filter(Boolean).join(', ')} – {a.pin_code}</Text>
                <Text style={[styles.addrText, Typography.tabularNums]}>{a.phone}</Text>
              </View>
            </View>
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 3).springify()}>
          <BillSummary
            quote={order.quote}
            total={order.total_paise}
            totalLabel={order.payment_status === 'paid' ? 'Paid' : 'Total'}
            footnote={order.payment_ref ? `UPI reference ${order.payment_ref}` : null}
          />
        </Animated.View>

        {/* A delivered order with several services offers "Print again" on each one instead. */}
        {order.status !== 'awaiting_payment' && !(order.status === 'delivered' && order.items.length > 1) ? (
          <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 4).springify()}>
            <Button
              label={reordering ? 'Creating your order…' : 'Order again'}
              variant="ghost"
              size="lg"
              icon={<RotateCcw size={18} color={Palette.primaryInk} strokeWidth={2.4} />}
              loading={reordering}
              onPress={() => {
                // Delivered orders' files are deleted for privacy: same options, upload again.
                if (order.status === 'delivered') {
                  printAgain(order.items[0], order.code);
                  return;
                }
                setReordering(true);
                api
                  .reorder(order.id)
                  .then((next) => router.push({ pathname: '/payment/[id]', params: { id: String(next.id) } }))
                  .catch((e: unknown) => toast.show(e instanceof Error ? e.message : 'Could not reorder', 'error'))
                  .finally(() => setReordering(false));
              }}
            />
            <Text style={styles.reorderNote}>
              {order.status === 'delivered' ? 'Same options, at today’s prices. You’ll upload your file again.' : 'Same files, options and address, at today’s prices.'}
            </Text>
          </Animated.View>
        ) : null}

        <View style={styles.helpRow}>
          <PressableScale onPress={() => router.push({ pathname: '/help', params: { order: order.code } })} style={styles.help}>
            <CircleHelp size={16} color={Palette.primaryInk} />
            <Text style={styles.helpText}>Need help?</Text>
          </PressableScale>
          {unpaid ? (
            <PressableScale onPress={() => setCancelOpen(true)} style={styles.help}>
              <XCircle size={16} color={Palette.error} />
              <Text style={[styles.helpText, { color: Palette.error }]}>Cancel order</Text>
            </PressableScale>
          ) : null}
        </View>
      </ScrollView>

      {unpaid ? (
        <StickyBar>
          <View style={styles.flex}>
            <Text style={[styles.barTotal, Typography.tabularNums]}>{rupees(order.total_paise)}</Text>
            <Text style={styles.meta}>{order.payment_status === 'failed' ? 'Last payment didn’t go through' : 'Payment pending'}</Text>
          </View>
          <Button label="Pay via UPI" onPress={() => router.push({ pathname: '/payment/[id]', params: { id: String(order.id) } })} style={styles.barBtn} />
        </StickyBar>
      ) : null}

      <BottomSheet visible={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this order?" subtitle="You haven’t been charged. You can always order again." scrollable={false}>
        <View style={styles.confirmRow}>
          <Button label="Keep order" variant="secondary" style={styles.flex} onPress={() => setCancelOpen(false)} />
          <Button
            label="Cancel"
            variant="danger"
            style={styles.flex}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              try {
                setOrder(await api.cancelOrder(order.id));
                toast.show('Order cancelled');
                setCancelOpen(false);
              } catch (e) {
                toast.show(e instanceof Error ? e.message : 'Could not cancel', 'error');
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  gap: { gap: Space.md },
  content: { padding: Layout.screenPadding, gap: Space.md, paddingBottom: Space.section },
  statusCard: { gap: Space.lg },
  statusTop: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  serviceIcon: { width: 48, height: 48, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { ...Typography.sectionTitle, color: Palette.textPrimary },
  statusSub: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  verifying: { flexDirection: 'row', gap: Space.sm, padding: Space.md, borderRadius: Radii.md, backgroundColor: Palette.printingSoft, alignItems: 'flex-start' },
  verifyingText: { ...Typography.caption, color: Palette.textSecondary, flex: 1, fontFamily: Fonts.medium },
  delivered: { ...Typography.body, color: Palette.slaSuccess, fontFamily: Fonts.bold },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  itemIcon: { width: 40, height: 40, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  fileName: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  meta: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  notes: { ...Typography.caption, color: Palette.textSecondary, fontStyle: 'italic' },
  addrRow: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  addrTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  addrText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, marginTop: Space.xxs },
  helpRow: { flexDirection: 'row', gap: Space.md, justifyContent: 'center' },
  deletedRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  deletedText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  reorderNote: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center', marginTop: Space.sm },
  help: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget, paddingHorizontal: Space.md },
  helpText: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.primaryInk },
  barTotal: { ...Typography.price, color: Palette.textPrimary },
  barBtn: { minWidth: 170 },
  confirmRow: { flexDirection: 'row', gap: Space.md },
}));
