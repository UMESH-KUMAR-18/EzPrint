import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CircleHelp, Clock, FileText, Image as ImageIcon, MapPin, RotateCcw, SearchX, ShieldCheck, XCircle } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BillSummary } from '@/components/order/BillSummary';
import { OrderProgress, SlaCountdown } from '@/components/order/OrderBits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardLabel, ChipList, ErrorState, ScreenHeader, StatusBadge, StickyBar } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { useToast } from '@/context/ToastContext';
import { ORDER_STATUS, formatDateTime, isActiveOrder, rupees, type OrderStatus } from '@/lib/format';
import { printAgain } from '@/lib/printAgain';
import { api, type Order } from '@/services/api';
import { ApiError } from '@/services/auth';

export default function OrderDetailScreen() {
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

  const v = visualFor(order.service_slug);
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
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={Palette.primary} colors={[Palette.primary]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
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
            {order.status !== 'cancelled' ? <OrderProgress status={order.status} /> : null}
            {isActiveOrder(order.status) && order.sla_deadline ? <SlaCountdown deadline={order.sla_deadline} /> : null}
            {verifying ? (
              <View style={styles.verifying}>
                <Clock size={16} color={Palette.printingAmber} />
                <Text style={styles.verifyingText}>We’re verifying your UPI payment. The 24-hour clock starts once it’s confirmed.</Text>
              </View>
            ) : null}
            {order.status === 'delivered' ? <Text style={styles.delivered}>Delivered. Thanks for printing with EzPrint!</Text> : null}
          </Card>
        </Animated.View>

        {order.files.length ? (
          <Animated.View entering={FadeInDown.delay(Motion.staggerMs).springify()}>
            <Card style={styles.gap}>
              <CardLabel>{order.files.length === 1 ? 'File' : 'Files'}</CardLabel>
              {order.files.map((f) => (
                <View key={f.upload_id} style={styles.fileRow}>
                  {f.content_type.startsWith('image') ? <ImageIcon size={16} color={Palette.textMuted} /> : <FileText size={16} color={Palette.textMuted} />}
                  <Text style={styles.fileName} numberOfLines={1}>{f.name}</Text>
                  {f.page_count ? <Text style={[styles.meta, Typography.tabularNums]}>{f.page_count} {f.page_count === 1 ? 'page' : 'pages'}</Text> : null}
                </View>
              ))}
              {order.status === 'delivered' ? (
                <View style={styles.deletedRow}>
                  <ShieldCheck size={14} color={Palette.primaryBright} strokeWidth={2.4} />
                  <Text style={styles.deletedText}>Deleted after delivery to keep them private</Text>
                </View>
              ) : null}
              <ChipList
                labels={
                  order.preference_labels ??
                  Object.entries(order.preferences).map(([k, val]) => {
                    const name = k.replace(/_/g, ' ');
                    return `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${String(val)}`;
                  })
                }
              />
              {order.notes ? <Text style={styles.notes}>“{order.notes}”</Text> : null}
            </Card>
          </Animated.View>
        ) : null}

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

        <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 4).springify()}>
          <Card style={styles.gap}>
            <CardLabel>Timeline</CardLabel>
            {[...order.status_history].reverse().map((h, i) => (
              <View key={`${h.status}-${h.at}`} style={styles.tl}>
                <View style={[styles.tlDot, i === 0 && styles.tlDotActive]} />
                <View style={styles.flex}>
                  <Text style={styles.tlTitle}>{ORDER_STATUS[h.status as OrderStatus]?.label ?? h.status}</Text>
                  <Text style={styles.meta}>{formatDateTime(h.at)}{h.note ? ` · ${h.note}` : ''}</Text>
                </View>
              </View>
            ))}
          </Card>
        </Animated.View>

        {order.status !== 'awaiting_payment' ? (
          <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 4).springify()}>
            <Button
              label={reordering ? 'Creating your order…' : 'Order again'}
              variant="ghost"
              size="lg"
              icon={<RotateCcw size={18} color={Palette.primary} strokeWidth={2.4} />}
              loading={reordering}
              onPress={() => {
                // Delivered orders' files are deleted for privacy: same options, upload again.
                if (order.status === 'delivered') {
                  printAgain(order);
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
            <CircleHelp size={16} color={Palette.primary} />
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

const styles = StyleSheet.create({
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
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  fileName: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  meta: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  notes: { ...Typography.caption, color: Palette.textSecondary, fontStyle: 'italic' },
  addrRow: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  addrTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  addrText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, marginTop: Space.xxs },
  tl: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  tlDot: { width: 12, height: 12, borderRadius: Radii.pill, backgroundColor: Palette.border, marginTop: Space.xs },
  tlDotActive: { backgroundColor: Palette.primaryBright },
  tlTitle: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  helpRow: { flexDirection: 'row', gap: Space.md, justifyContent: 'center' },
  deletedRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  deletedText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  reorderNote: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center', marginTop: Space.sm },
  help: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget, paddingHorizontal: Space.md },
  helpText: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.primary },
  barTotal: { ...Typography.price, color: Palette.textPrimary },
  barBtn: { minWidth: 170 },
  confirmRow: { flexDirection: 'row', gap: Space.md },
});
