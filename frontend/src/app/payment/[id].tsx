import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  FlaskConical,
  Info,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Confetti } from '@/components/order/Confetti';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useToast } from '@/context/ToastContext';
import { deliveryPromise, rupees } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { api, type Order } from '@/services/api';

const UPI_APPS = [
  { key: 'gpay', name: 'Google Pay', initial: 'G', scheme: Platform.OS === 'ios' ? 'gpay://upi/pay' : 'tez://upi/pay' },
  { key: 'phonepe', name: 'PhonePe', initial: 'P', scheme: 'phonepe://pay' },
  { key: 'paytm', name: 'Paytm', initial: 'P', scheme: 'paytmmp://pay' },
  { key: 'any', name: 'Any UPI app', initial: '', scheme: 'upi://pay' },
] as const;

type Phase = 'choose' | 'verifying' | 'paid';

export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [phase, setPhase] = useState<Phase>('choose');
  const [askOpen, setAskOpen] = useState(false);
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const launched = useRef(false);

  const load = useCallback(
    () =>
      api
        .order(Number(id))
        .then((o) => {
          setOrder(o);
          if (o.payment_status === 'paid') setPhase('paid');
          else if (o.payment_status === 'verifying') setPhase('verifying');
        })
        .catch((e: unknown) => {
          toast.show(e instanceof Error ? e.message : 'Could not load order', 'error');
        }),
    [id, toast]
  );

  useEffect(() => {
    void load();
  }, [load]);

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
        toast.show('No UPI app found on this device', 'error');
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
      setPhase(updated.payment_status === 'paid' ? 'paid' : 'verifying');
      haptic.success();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not confirm payment', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function simulate() {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await api.simulatePayment(order.id);
      setOrder(updated);
      setPhase('paid');
      haptic.success();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Simulation failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  const goToOrder = () => router.replace({ pathname: '/order/[id]', params: { id: String(id) } });

  if (!order) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.content}>
          <Skeleton height={180} radius={Radii.sheet} />
          <Skeleton height={64} radius={Radii.lg} />
          <Skeleton height={64} radius={Radii.lg} />
          <Skeleton height={64} radius={Radii.lg} />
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
          <Animated.View entering={ZoomIn.springify().damping(9)} style={[styles.doneBadge, { backgroundColor: paid ? Palette.slaSuccess : Palette.printingAmber }]}>
            {paid ? <Check size={56} color={Palette.textInverse} strokeWidth={3.2} /> : <Clock size={50} color={Palette.textInverse} strokeWidth={2.6} />}
          </Animated.View>
          <Animated.Text entering={FadeInDown.delay(150).springify()} style={styles.doneTitle}>
            {paid ? 'Order confirmed!' : 'Payment received — verifying'}
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(250).springify()} style={styles.doneText}>
            {paid
              ? `We’re on it. Your prints arrive by ${deliveryPromise(order.sla_deadline)}.`
              : 'We’re matching your UPI payment. Your 24-hour clock starts the moment it’s verified — usually within minutes.'}
          </Animated.Text>
          <Animated.View entering={FadeInDown.delay(350).springify()} style={styles.receipt}>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Order</Text>
              <Text style={[styles.receiptValue, Typography.tabularNums]}>#{order.code}</Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Amount</Text>
              <Text style={[styles.receiptValue, Typography.tabularNums]}>{rupees(order.total_paise)}</Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>{order.service_name}</Text>
              <Text style={styles.receiptValue}>{order.quote.summary}</Text>
            </View>
          </Animated.View>
        </View>
        <View style={styles.doneActions}>
          <Button label="Track order" onPress={goToOrder} trailing={<ArrowRight size={18} color={Palette.ctaText} strokeWidth={2.6} />} />
          <Button label="Back to home" variant="secondary" onPress={() => router.replace('/(tabs)')} />
        </View>
      </SafeAreaView>
    );
  }

  const payment = order.payment;
  const canPay = Boolean(payment?.upi_url) && Platform.OS !== 'web';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Payment" subtitle={`Order #${order.code}`} onBack={goToOrder} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInDown.springify()}>
          <LinearGradient colors={[Palette.primary, Palette.primaryBright]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.amountCard}>
            <View style={styles.ring} />
            <Text style={styles.amountLabel}>AMOUNT TO PAY</Text>
            <Text style={[styles.amount, Typography.tabularNums]}>{rupees(order.total_paise)}</Text>
            <Text style={styles.amountMeta}>
              {order.service_name} · {order.quote.summary}
            </Text>
            {payment?.payee_vpa ? (
              <View style={styles.payee}>
                <Wallet size={14} color={Palette.primary} />
                <Text style={styles.payeeText}>
                  {payment.payee_name} · {payment.payee_vpa}
                </Text>
              </View>
            ) : null}
          </LinearGradient>
        </Animated.View>

        {canPay ? (
          <>
            <Text style={styles.section}>Pay with UPI</Text>
            {UPI_APPS.map((app, i) => (
              <Animated.View key={app.key} entering={FadeInDown.delay((i + 1) * Motion.staggerMs).springify()}>
                <PressableScale onPress={() => void payWith(app.scheme)} style={styles.appRow} hapticKind="none" accessibilityLabel={`Pay with ${app.name}`}>
                  <View style={styles.appIcon}>
                    {app.initial ? <Text style={styles.appInitial}>{app.initial}</Text> : <Smartphone size={20} color={Palette.primary} />}
                  </View>
                  <Text style={styles.appName}>{app.name}</Text>
                  <ChevronRight size={18} color={Palette.textMuted} />
                </PressableScale>
              </Animated.View>
            ))}
            <PressableScale onPress={() => setAskOpen(true)} style={styles.already}>
              <Text style={styles.alreadyText}>Already paid? Tell us</Text>
            </PressableScale>
          </>
        ) : (
          <Animated.View entering={FadeIn} style={styles.notice}>
            <Info size={18} color={Palette.primary} />
            <Text style={styles.noticeText}>
              {Platform.OS === 'web'
                ? 'UPI apps open on your phone. Open EzPrint on your mobile to pay.'
                : __DEV__
                  ? 'UPI payments aren’t configured on the server yet. Set MERCHANT_UPI_ID in the backend .env to enable GPay, PhonePe & Paytm.'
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
          <Text style={styles.secureText}>Payments go straight to EzPrint via UPI. We never see your PIN.</Text>
        </View>
        <PressableScale onPress={goToOrder} style={styles.later}>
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
        <Button label="Not yet — try again" variant="secondary" onPress={() => setAskOpen(false)} />
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  content: { padding: Layout.screenPadding, gap: Space.md, paddingBottom: Space.section },
  amountCard: { borderRadius: Radii.sheet, padding: Space.xxl, overflow: 'hidden', gap: Space.xs },
  ring: { position: 'absolute', width: 240, height: 240, borderRadius: Radii.pill, borderWidth: 1, borderColor: Palette.heroGlow, right: -80, top: -100 },
  amountLabel: { ...Typography.micro, color: Palette.inverseMuted, letterSpacing: 1 },
  amount: { ...Typography.display, fontSize: 42, lineHeight: 48, color: Palette.textInverse },
  amountMeta: { ...Typography.body, color: Palette.inverseMuted },
  payee: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Palette.surface, alignSelf: 'flex-start', paddingHorizontal: Space.md, paddingVertical: Space.xs + 2, borderRadius: Radii.pill, marginTop: Space.md },
  payeeText: { ...Typography.caption, color: Palette.primary },
  section: { ...Typography.sectionTitle, color: Palette.textPrimary, marginTop: Space.sm },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md, backgroundColor: Palette.surface, borderRadius: Radii.lg, borderWidth: 1, borderColor: Palette.border, padding: Space.lg, minHeight: 64 },
  appIcon: { width: 40, height: 40, borderRadius: Radii.md, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  appInitial: { ...Typography.sectionTitle, color: Palette.primary },
  appName: { ...Typography.cardTitle, color: Palette.textPrimary, flex: 1 },
  already: { minHeight: Layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' },
  alreadyText: { ...Typography.body, color: Palette.primaryBright, fontFamily: Fonts.bold },
  notice: { flexDirection: 'row', gap: Space.md, padding: Space.lg, borderRadius: Radii.lg, backgroundColor: Palette.primarySoft, alignItems: 'flex-start' },
  noticeText: { ...Typography.body, color: Palette.primary, flex: 1 },
  dev: { gap: Space.sm, padding: Space.lg, borderRadius: Radii.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: Palette.printingAmber, backgroundColor: Palette.printingSoft },
  devHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  devTitle: { ...Typography.cardTitle, color: Palette.printingAmber },
  devText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium },
  secure: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, justifyContent: 'center', marginTop: Space.sm },
  secureText: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium, flexShrink: 1 },
  later: { minHeight: Layout.minTouchTarget, alignItems: 'center', justifyContent: 'center' },
  laterText: { ...Typography.caption, color: Palette.textMuted, textDecorationLine: 'underline' },
  doneWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.xxl, gap: Space.md },
  doneBadge: { width: 112, height: 112, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', marginBottom: Space.md },
  doneTitle: { ...Typography.heroTitle, color: Palette.textPrimary, textAlign: 'center' },
  doneText: { ...Typography.body, color: Palette.textMuted, textAlign: 'center', maxWidth: 340 },
  receipt: { alignSelf: 'stretch', backgroundColor: Palette.surface, borderRadius: Radii.lg, borderWidth: 1, borderColor: Palette.border, padding: Space.lg, gap: Space.sm, marginTop: Space.md },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.md },
  receiptLabel: { ...Typography.body, color: Palette.textMuted },
  receiptValue: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  doneActions: { padding: Layout.screenPadding, gap: Space.sm },
});
