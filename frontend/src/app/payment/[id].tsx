import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Clock,
  FlaskConical,
  Info,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react-native';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Confetti } from '@/components/order/Confetti';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardLabel, ErrorState, ScreenHeader } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { deliveryPromise, rupees } from '@/lib/format';
import { isCheckoutAvailable, openCheckout, type CheckoutMode } from '@/lib/cashfree';
import { haptic } from '@/lib/haptics';
import { api, type Order, type PaymentState } from '@/services/api';

const UPI_APPS = [
  { key: 'gpay', name: 'Google Pay', initial: 'G', scheme: Platform.OS === 'ios' ? 'gpay://upi/pay' : 'tez://upi/pay' },
  { key: 'phonepe', name: 'PhonePe', initial: 'P', scheme: 'phonepe://pay' },
  { key: 'paytm', name: 'Paytm', initial: 'P', scheme: 'paytmmp://pay' },
  { key: 'any', name: 'Any UPI app', initial: '', scheme: 'upi://pay' },
] as const;

/** After the checkout closes, UPI can take a few seconds to settle. */
const VERIFY_TRIES = 5;
const VERIFY_GAP_MS = 2000;

type Phase = 'choose' | 'verifying' | 'paid';

/** The screen only ever shows "paid" when the server says so. */
function phaseOf(order: Order): Phase {
  if (order.payment_status === 'paid') return 'paid';
  if (order.payment_status === 'verifying') return 'verifying';
  return 'choose';
}

export default function PaymentScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>('choose');
  const [askOpen, setAskOpen] = useState(false);
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const launched = useRef(false);
  // Cashfree checkout
  const [paying, setPaying] = useState<'opening' | 'open' | 'confirming' | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const checkoutOpen = useRef(false);
  const stopListening = useRef<(() => void) | null>(null);
  const mounted = useRef(true);

  const load = useCallback(
    () =>
      api
        .order(Number(id))
        .then(async (o) => {
          // Reopened after leaving mid-payment: trust the server's check, not the saved status.
          if (o.payment?.provider === 'cashfree' && o.payment.configured) {
            o = await api.verifyPayment(o.id).then((s) => s.order, () => o);
          }
          setOrder(o);
          setLoadFailed(false);
          setPhase(phaseOf(o));
          return o;
        })
        .catch(() => {
          setLoadFailed(true);
          return null;
        }),
    [id]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const applyState = useCallback((state: PaymentState) => {
    setOrder(state.order);
    setPhase(phaseOf(state.order));
    setCancelled(state.attempt_status === 'USER_CANCELLED');
  }, []);

  /** The checkout closed. Ask the server until the payment has a clear answer. */
  const confirmWithServer = useCallback(async () => {
    if (!checkoutOpen.current) return;
    checkoutOpen.current = false;
    stopListening.current?.();
    stopListening.current = null;
    setPaying('confirming');
    let last: PaymentState | null = null;
    for (let i = 0; i < VERIFY_TRIES && mounted.current; i++) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, VERIFY_GAP_MS));
      last = (await api.verifyPayment(Number(id)).catch(() => null)) ?? last;
      if (last && last.attempt_status !== 'INITIATED' && last.attempt_status !== 'PENDING') break;
    }
    if (!mounted.current) return;
    setPaying(null);
    if (!last) {
      toast.show('We couldn’t check your payment. If money left your account, don’t pay again. Reopen this order in a moment.', 'error');
      return;
    }
    applyState(last);
    if (last.order.payment_status === 'paid') haptic.success();
    else if (last.attempt_status === 'FAILED') haptic.error();
  }, [applyState, id, toast]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopListening.current?.();
    };
  }, []);

  async function payOnline(mode: CheckoutMode) {
    // "open" may be stale if the SDK closed without telling us; the server prevents double payment.
    if (!order || paying === 'opening' || paying === 'confirming') return;
    stopListening.current?.();
    haptic.cta();
    setCancelled(false);
    setPaying('opening');
    try {
      const state = await api.startPayment(order.id);
      if (!mounted.current) return;
      if (!state.checkout) {
        // Already paid, or an earlier payment is still processing.
        applyState(state);
        setPaying(null);
        return;
      }
      setOrder(state.order);
      checkoutOpen.current = true;
      stopListening.current = openCheckout(state.checkout, mode, () => void confirmWithServer());
      setPaying('open');
    } catch (e) {
      checkoutOpen.current = false;
      if (!mounted.current) return;
      setPaying(null);
      toast.show(e instanceof Error ? e.message : 'Could not open the payment', 'error');
    }
  }

  // When the customer returns from their UPI app, ask how it went.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && launched.current) {
        launched.current = false;
        setAskOpen(true);
      }
    });
    return () => sub.remove();
  }, []);

  async function payWith(scheme: string) {
    const url = order?.payment?.upi_url;
    if (!url) return;
    haptic.cta();
    const query = url.slice(url.indexOf('?'));
    launched.current = true;
    try {
      await Linking.openURL(`${scheme}${query}`);
    } catch {
      try {
        await Linking.openURL(url);
      } catch {
        launched.current = false;
        toast.show('No UPI app found on this phone. Install GPay, PhonePe or Paytm to pay.', 'error');
      }
    }
  }

  async function confirmPaid() {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await api.confirmPayment(order.id, utr.trim() || null);
      setOrder(updated);
      setAskOpen(false);
      setPhase(phaseOf(updated) === 'paid' ? 'paid' : 'verifying');
      haptic.success();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not confirm payment', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function checkAgain() {
    setChecking(true);
    const fresh = await load(); // for Cashfree this also re-checks with the gateway
    setChecking(false);
    if (!fresh) toast.show('Couldn’t check right now. Try again in a moment.', 'error');
    else if (fresh.payment_status === 'paid') haptic.success();
    else if (fresh.payment_status === 'verifying') toast.show('Still verifying. We’ll update your order as soon as it’s confirmed.', 'info');
  }

  async function simulate() {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await api.simulatePayment(order.id);
      setOrder(updated);
      setPhase(phaseOf(updated));
      haptic.success();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Simulation failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  const goToOrder = () => router.replace({ pathname: '/order/[id]', params: { id: String(id) } });

  if (!order && loadFailed) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Payment" onBack={goToOrder} />
        <View style={styles.content}>
          <ErrorState text="We couldn’t load your payment details. Your order is saved. Check your connection and try again." onRetry={() => void load()} />
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Payment" onBack={goToOrder} />
        <View style={styles.content}>
          <Skeleton height={168} radius={Radii.lg} />
          <Skeleton height={24} width="40%" />
          <Skeleton height={240} radius={Radii.lg} />
        </View>
      </SafeAreaView>
    );
  }

  if (phase !== 'choose') {
    const paid = phase === 'paid';
    return (
      <SafeAreaView style={styles.safe}>
        {paid ? <Confetti /> : null}
        <View style={styles.doneWrap}>
          <Animated.View entering={ZoomIn.springify().damping(14)} style={[styles.doneBadge, { backgroundColor: paid ? Palette.slaFill : Palette.printingFill }]}>
            {paid ? <Check size={48} color={Palette.textInverse} strokeWidth={3} /> : <Clock size={44} color={Palette.textInverse} strokeWidth={2.6} />}
          </Animated.View>
          <Animated.Text entering={FadeInDown.delay(150).springify()} style={styles.doneTitle} accessibilityRole="header">
            {paid ? 'Order confirmed' : 'Verifying your payment'}
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(250).springify()} style={styles.doneText}>
            {paid
              ? `We’re on it. Your prints arrive by ${deliveryPromise(order.sla_deadline)}.`
              : 'We’re matching your UPI payment. Your 24-hour clock starts the moment it’s confirmed, usually within minutes.'}
          </Animated.Text>
          <Animated.View entering={FadeInDown.delay(350).springify()} style={styles.receiptWrap}>
            <Card style={styles.receipt}>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>Order</Text>
                <Text style={[styles.receiptValue, Typography.tabularNums]}>#{order.code}</Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>{paid ? 'Paid' : 'Amount'}</Text>
                <Text style={[styles.receiptValue, Typography.tabularNums]}>{rupees(order.total_paise)}</Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>{order.service_name}</Text>
                <Text style={[styles.receiptValue, styles.receiptSummary]} numberOfLines={2}>
                  {order.quote.summary}
                </Text>
              </View>
            </Card>
          </Animated.View>
          {!paid ? (
            <PressableScale onPress={() => void checkAgain()} disabled={checking} style={styles.checkAgain} accessibilityLabel="Check payment status again">
              <RefreshCw size={16} color={Palette.primaryBright} strokeWidth={2.4} />
              <Text style={styles.checkAgainText}>{checking ? 'Checking…' : 'Check again'}</Text>
            </PressableScale>
          ) : null}
        </View>
        <View style={styles.doneActions}>
          <Button label="Track order" onPress={goToOrder} trailing={<ArrowRight size={18} color={Palette.ctaText} strokeWidth={2.6} />} />
          <Button label="Back to home" variant="secondary" onPress={() => router.replace('/(tabs)')} />
        </View>
      </SafeAreaView>
    );
  }

  const payment = order.payment;
  const online = payment?.provider === 'cashfree';
  const canPayOnline = online && payment.configured && isCheckoutAvailable();
  const canPay = Boolean(payment?.upi_url) && Platform.OS !== 'web';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Payment" subtitle={`Order #${order.code}`} onBack={goToOrder} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInDown.springify()}>
          <Card style={styles.amountCard}>
            <CardLabel>Amount to pay</CardLabel>
            <Text style={[styles.amount, Typography.tabularNums]} accessibilityLabel={`Amount to pay ${rupees(order.total_paise)}`}>
              {rupees(order.total_paise)}
            </Text>
            <Text style={styles.amountMeta} numberOfLines={2}>
              {order.service_name} · {order.quote.summary}
            </Text>
            {payment?.payee_vpa ? (
              <View style={styles.payee}>
                <View style={styles.payeeIcon}>
                  <Wallet size={16} color={Palette.primaryBright} strokeWidth={2.2} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.payeeName} numberOfLines={1}>
                    {payment.payee_name}
                  </Text>
                  <Text style={styles.payeeVpa} numberOfLines={1}>
                    {payment.payee_vpa}
                  </Text>
                </View>
              </View>
            ) : null}
          </Card>
        </Animated.View>

        {order.payment_status === 'failed' ? (
          <Animated.View entering={FadeIn} style={[styles.notice, styles.noticeError]} accessibilityRole="alert">
            <CircleAlert size={18} color={Palette.error} />
            <Text style={[styles.noticeText, styles.noticeErrorText]}>Your last payment didn’t go through. Try again with any UPI app below.</Text>
          </Animated.View>
        ) : cancelled ? (
          <Animated.View entering={FadeIn} style={styles.notice} accessibilityRole="alert">
            <Info size={18} color={Palette.primaryInk} />
            <Text style={styles.noticeText}>Payment not completed. Your order is saved, so you can try again whenever you’re ready.</Text>
          </Animated.View>
        ) : null}

        {canPayOnline ? (
          <Animated.View entering={FadeInDown.delay(Motion.staggerMs).springify()} style={styles.online}>
            {payment.environment === 'SANDBOX' ? (
              <View style={styles.devHead}>
                <FlaskConical size={16} color={Palette.printingAmber} />
                <Text style={styles.testText}>Test payment. No real money is charged.</Text>
              </View>
            ) : null}
            <Button
              label={paying === 'confirming' ? 'Checking your payment…' : `Pay ${rupees(order.total_paise)} with UPI`}
              onPress={() => void payOnline('upi')}
              loading={paying === 'opening' || paying === 'confirming'}
            />
            <Text style={styles.onlineHint}>
              {paying === 'confirming' ? 'Keep this screen open for a few seconds.' : 'Google Pay, PhonePe, Paytm or any UPI app on this phone.'}
            </Text>
            {paying === 'open' ? (
              <PressableScale onPress={() => void confirmWithServer()} style={styles.linkBtn}>
                <Text style={styles.linkText}>Finished paying? Check status</Text>
              </PressableScale>
            ) : !paying ? (
              <PressableScale onPress={() => void payOnline('web')} style={styles.linkBtn}>
                <Text style={styles.linkText}>UPI app not opening? Use the payment page</Text>
              </PressableScale>
            ) : null}
          </Animated.View>
        ) : canPay ? (
          <>
            <Text style={styles.section} accessibilityRole="header">
              Pay with UPI
            </Text>
            <Animated.View entering={FadeInDown.delay(Motion.staggerMs).springify()}>
              <Card style={styles.appList}>
                {UPI_APPS.map((app, i) => (
                  <Fragment key={app.key}>
                    {i > 0 ? <View style={styles.appDivider} /> : null}
                    <PressableScale onPress={() => void payWith(app.scheme)} style={styles.appRow} hapticKind="none" scaleTo={0.98} accessibilityLabel={`Pay ${rupees(order.total_paise)} with ${app.name}`}>
                      <View style={styles.appIcon}>
                        {app.initial ? <Text style={styles.appInitial}>{app.initial}</Text> : <Smartphone size={20} color={Palette.primaryInk} />}
                      </View>
                      <Text style={styles.appName}>{app.name}</Text>
                      <ChevronRight size={18} color={Palette.textMuted} />
                    </PressableScale>
                  </Fragment>
                ))}
              </Card>
            </Animated.View>
            <PressableScale onPress={() => setAskOpen(true)} style={styles.linkBtn}>
              <Text style={styles.linkText}>Already paid? Tell us</Text>
            </PressableScale>
          </>
        ) : (
          <Animated.View entering={FadeIn} style={styles.notice}>
            <Info size={18} color={Palette.primaryInk} />
            <Text style={styles.noticeText}>
              {Platform.OS === 'web'
                ? 'UPI apps open on your phone. Open EzPrint on your mobile to pay.'
                : online && payment.configured
                  ? __DEV__
                    ? 'Cashfree needs a development build; it can’t run in Expo Go. See PAYMENT_INTEGRATION.md.'
                    : 'Please update EzPrint to the latest version to pay.'
                : __DEV__
                  ? 'UPI payments aren’t configured on the server yet. Check the CASHFREE_ settings in the backend .env and the server log.'
                  : 'UPI payments are briefly unavailable. Your order is saved: pay later from your order page, or contact us from Help.'}
            </Text>
          </Animated.View>
        )}

        {payment?.dev_simulation ? (
          <Animated.View entering={FadeIn.delay(300)} style={styles.dev}>
            <View style={styles.devHead}>
              <FlaskConical size={16} color={Palette.printingAmber} />
              <Text style={styles.devTitle}>Development mode</Text>
            </View>
            <Text style={styles.devText}>Skip the real payment to test the rest of the order flow.</Text>
            <Button label="Simulate successful payment" variant="secondary" size="md" onPress={() => void simulate()} loading={busy} />
          </Animated.View>
        ) : null}

        <View style={styles.secure}>
          <ShieldCheck size={16} color={Palette.textMuted} />
          <Text style={styles.secureText}>You pay in your own UPI app. We never see your UPI PIN.</Text>
        </View>
        <PressableScale onPress={goToOrder} style={styles.linkBtn}>
          <Text style={styles.laterText}>Pay later from your order page</Text>
        </PressableScale>
      </ScrollView>

      <BottomSheet visible={askOpen} onClose={() => setAskOpen(false)} title="Did the payment go through?" subtitle={`${rupees(order.total_paise)} to ${payment?.payee_name ?? 'EzPrint'}`}>
        <TextField
          label="UPI reference / UTR (optional)"
          value={utr}
          onChangeText={(t) => setUtr(t.replace(/[^0-9A-Za-z]/g, '').slice(0, 22))}
          placeholder="12-digit number from your UPI app"
          keyboardType="number-pad"
          hint="Helps us verify faster. Find it in your UPI app’s payment details."
          style={Typography.tabularNums}
        />
        <Button label="Yes, I’ve paid" onPress={() => void confirmPaid()} loading={busy} />
        <Button label="Not yet, try again" variant="secondary" onPress={() => setAskOpen(false)} />
      </BottomSheet>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  content: { padding: Layout.screenPadding, gap: Space.md, paddingBottom: Space.section },
  amountCard: { gap: Space.xs, padding: Space.xl },
  amount: { ...Typography.amount, color: Palette.textPrimary, marginTop: Space.xxs },
  amountMeta: { ...Typography.body, color: Palette.textMuted },
  payee: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginTop: Space.md,
    paddingTop: Space.md,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
  },
  payeeIcon: { width: 36, height: 36, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  payeeName: { ...Typography.bodyStrong, color: Palette.textPrimary },
  payeeVpa: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  section: { ...Typography.sectionTitle, color: Palette.textPrimary, marginTop: Space.sm },
  appList: { padding: 0, overflow: 'hidden' },
  appDivider: { height: 1, backgroundColor: Palette.border, marginLeft: Space.lg + 40 + Space.md },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md, backgroundColor: Palette.surface, paddingHorizontal: Space.lg, minHeight: 64 },
  appIcon: { width: 40, height: 40, borderRadius: Radii.md, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  appInitial: { ...Typography.cardTitle, fontFamily: Fonts.extrabold, color: Palette.primaryInk },
  appName: { ...Typography.cardTitle, color: Palette.textPrimary, flex: 1 },
  online: { gap: Space.sm },
  onlineHint: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center' },
  testText: { ...Typography.caption, fontFamily: Fonts.bold, color: Palette.printingAmber, flexShrink: 1 },
  linkBtn: { minHeight: Layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' },
  linkText: { ...Typography.body, color: Palette.primaryBright, fontFamily: Fonts.bold },
  notice: { flexDirection: 'row', gap: Space.md, padding: Space.lg, borderRadius: Radii.lg, backgroundColor: Palette.primarySoft, alignItems: 'flex-start' },
  noticeText: { ...Typography.body, color: Palette.primaryInk, flex: 1 },
  noticeError: { backgroundColor: Palette.errorSoft },
  noticeErrorText: { color: Palette.error },
  dev: { gap: Space.sm, padding: Space.lg, borderRadius: Radii.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: Palette.printingAmber, backgroundColor: Palette.printingSoft },
  devHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  devTitle: { ...Typography.cardTitle, color: Palette.printingAmber },
  devText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium },
  secure: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, justifyContent: 'center', marginTop: Space.sm },
  secureText: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium, flexShrink: 1 },
  laterText: { ...Typography.caption, color: Palette.textMuted, textDecorationLine: 'underline' },
  doneWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.xxl, gap: Space.md },
  doneBadge: { width: 96, height: 96, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', marginBottom: Space.sm },
  doneTitle: { ...Typography.heroTitle, color: Palette.textPrimary, textAlign: 'center' },
  doneText: { ...Typography.body, color: Palette.textMuted, textAlign: 'center', maxWidth: 340 },
  receiptWrap: { alignSelf: 'stretch', marginTop: Space.md },
  receipt: { gap: Space.sm },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.md },
  receiptLabel: { ...Typography.body, color: Palette.textMuted },
  receiptValue: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  receiptSummary: { flexShrink: 1, textAlign: 'right' },
  checkAgain: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget, paddingHorizontal: Space.md },
  checkAgainText: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.primaryBright },
  doneActions: { padding: Layout.screenPadding, gap: Space.sm },
}));
