import { router, useFocusEffect } from 'expo-router';
import { CloudUpload, LockKeyhole, MapPin, PackageCheck, ReceiptText, RefreshCw, ShieldCheck, SlidersHorizontal, WifiOff } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BannerCarousel } from '@/components/home/BannerCarousel';
import { LocationHeader } from '@/components/home/LocationHeader';
import { PinCodeSheet } from '@/components/home/PinCodeSheet';
import { ServiceGrid } from '@/components/home/ServiceGrid';
import { OrderProgress, SlaCountdown } from '@/components/order/OrderBits';
import { Button } from '@/components/ui/Button';
import { SectionTitle, StatusBadge } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { greeting, isActiveOrder, rupees } from '@/lib/format';
import { api, type Banner, type Order, type Service } from '@/services/api';

/** Only claims the product actually guarantees — trust copy must stay literally true. */
const TRUST_POINTS = [
  { icon: ShieldCheck, title: 'Secure payments', text: 'Pay in your own UPI app' },
  { icon: LockKeyhole, title: 'Private files', text: 'Only used for your order' },
  { icon: ReceiptText, title: 'No surprises', text: 'Full bill before you pay' },
] as const;

const STEPS = [
  { icon: CloudUpload, title: 'Upload', text: 'PDFs or photos from Files, WhatsApp or Drive' },
  { icon: SlidersHorizontal, title: 'Customise', text: 'Colour, sides, copies — live price' },
  { icon: PackageCheck, title: 'Doorstep', text: 'Printed & delivered within 24 hours' },
];

export default function HomeScreen() {
  const { user, status } = useAuth();
  const { pin, ready } = useLocation();
  const [services, setServices] = useState<Service[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannersLoading, setBannersLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const scrollY = useSharedValue(0);

  const loadServices = useCallback(
    () =>
      api
        .services()
        .then((list) => {
          setServices(list);
          setOffline(false);
        })
        .catch(() => setOffline(true))
        .finally(() => setLoading(false)),
    []
  );

  const loadBanners = useCallback(
    () =>
      api
        .banners(pin)
        .then(setBanners)
        .catch(() => setBanners([]))
        .finally(() => setBannersLoading(false)),
    [pin]
  );

  const loadActiveOrder = useCallback(async () => {
    if (status !== 'authed') {
      setActiveOrder(null);
      return;
    }
    try {
      const orders = await api.orders();
      setActiveOrder(orders.find((o) => isActiveOrder(o.status) || o.status === 'awaiting_payment') ?? null);
    } catch {
      /* non-critical */
    }
  }, [status]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  useEffect(() => {
    if (ready) void loadBanners();
  }, [ready, loadBanners]);

  useFocusEffect(
    useCallback(() => {
      void loadActiveOrder();
    }, [loadActiveOrder])
  );

  useEffect(() => {
    if (ready && !pin) {
      const t = setTimeout(() => setSheetOpen(true), 900);
      return () => clearTimeout(t);
    }
  }, [ready, pin]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadServices(), loadBanners(), loadActiveOrder()]);
    setRefreshing(false);
  };

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.set(e.contentOffset.y);
    },
  });
  const dividerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [0, 24], [0, 1], 'clamp'),
  }));

  const firstName = user?.full_name?.split(' ')[0];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <LocationHeader onPressLocation={() => setSheetOpen(true)} />
        <Animated.View style={[styles.divider, dividerStyle]} />
      </View>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={Palette.primary} colors={[Palette.primary]} />}>
        <Animated.View entering={FadeInDown.springify()} style={styles.greet}>
          <Text style={styles.greetSmall}>
            {greeting()}
            {firstName ? `, ${firstName}` : ''}
          </Text>
          <Text style={styles.greetBig}>What are we printing today?</Text>
        </Animated.View>

        {ready && !pin ? (
          <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.pad}>
            <PressableScale onPress={() => setSheetOpen(true)} style={styles.pinPrompt}>
              <View style={styles.pinPromptIcon}>
                <MapPin size={20} color={Palette.cta} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.pinPromptTitle}>Check 24-hour delivery</Text>
                <Text style={styles.pinPromptText}>Enter your pin code to see if we’re live near you.</Text>
              </View>
            </PressableScale>
          </Animated.View>
        ) : null}

        <BannerCarousel banners={banners} loading={bannersLoading} />

        {activeOrder ? (
          <Animated.View entering={FadeInDown.delay(80).springify()} style={styles.pad}>
            <PressableScale
              accessibilityLabel={`Track order ${activeOrder.code}`}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(activeOrder.id) } })}
              style={styles.activeCard}
              scaleTo={0.98}>
              <View style={styles.activeTop}>
                <View style={styles.flex}>
                  <Text style={styles.activeLabel}>{activeOrder.status === 'awaiting_payment' ? 'FINISH YOUR ORDER' : 'TRACK YOUR ORDER'}</Text>
                  <Text style={styles.activeTitle} numberOfLines={1}>
                    {activeOrder.service_name} · {rupees(activeOrder.total_paise)}
                  </Text>
                </View>
                <StatusBadge status={activeOrder.status} />
              </View>
              {activeOrder.sla_deadline && isActiveOrder(activeOrder.status) ? <SlaCountdown deadline={activeOrder.sla_deadline} /> : null}
              <OrderProgress status={activeOrder.status} />
            </PressableScale>
          </Animated.View>
        ) : null}

        <View style={styles.pad}>
          <SectionTitle title="Print anything" />
          {offline && !services.length ? (
            <View style={styles.offline}>
              <WifiOff size={28} color={Palette.textMuted} />
              <Text style={styles.offlineTitle}>Can’t reach EzPrint</Text>
              <Text style={styles.offlineText}>Check your internet, or make sure the backend is running on your network.</Text>
              <Button label="Try again" variant="ghost" size="md" icon={<RefreshCw size={16} color={Palette.primary} />} onPress={() => { setLoading(true); void loadServices(); }} />
            </View>
          ) : (
            <ServiceGrid services={services} loading={loading} />
          )}
        </View>

        <View style={styles.pad}>
          <SectionTitle title="How EzPrint works" />
          <View style={styles.steps}>
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <Animated.View key={step.title} entering={FadeInDown.delay(200 + i * Motion.staggerMs).springify()} style={styles.step}>
                  <View style={styles.stepIcon}>
                    <Icon size={20} color={Palette.primaryBright} />
                  </View>
                  <Text style={styles.stepNum}>0{i + 1}</Text>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepText}>{step.text}</Text>
                </Animated.View>
              );
            })}
          </View>
        </View>

        <View style={[styles.pad, styles.trust]}>
          {TRUST_POINTS.map(({ icon: Icon, title, text }) => (
            <View key={title} style={styles.trustItem}>
              <Icon size={20} color={Palette.primaryBright} strokeWidth={2} />
              <Text style={styles.trustTitle}>{title}</Text>
              <Text style={styles.trustText}>{text}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.footer}>Made for the night-before, not the night-before-the-night-before.</Text>
      </Animated.ScrollView>
      <PinCodeSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  header: { backgroundColor: Palette.canvas, zIndex: 2 },
  divider: { height: 1, backgroundColor: Palette.border },
  content: { paddingBottom: Layout.tabBarHeight + Space.section + Space.xl, gap: Space.xl },
  pad: { paddingHorizontal: Layout.screenPadding },
  greet: { paddingHorizontal: Layout.screenPadding, paddingTop: Space.sm, gap: Space.xxs },
  greetSmall: { ...Typography.body, color: Palette.textMuted },
  greetBig: { ...Typography.heroTitle, color: Palette.textPrimary },
  pinPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.lg,
    borderRadius: Radii.lg,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderStyle: 'dashed',
  },
  pinPromptIcon: { width: 44, height: 44, borderRadius: Radii.md, backgroundColor: Palette.ctaSoft, alignItems: 'center', justifyContent: 'center' },
  pinPromptTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  pinPromptText: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  activeCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    padding: Space.lg,
    gap: Space.md,
  },
  activeTop: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  activeLabel: { ...Typography.micro, color: Palette.primaryBright, letterSpacing: 0.8 },
  activeTitle: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.xxs },
  offline: { alignItems: 'center', gap: Space.sm, padding: Space.xxl, backgroundColor: Palette.surface, borderRadius: Radii.xl, borderWidth: 1, borderColor: Palette.border },
  offlineTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  offlineText: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center', fontFamily: Fonts.medium, marginBottom: Space.sm },
  steps: { flexDirection: 'row', gap: Space.sm },
  step: { flex: 1, backgroundColor: Palette.surface, borderRadius: Radii.lg, borderWidth: 1, borderColor: Palette.border, padding: Space.md, gap: Space.xxs },
  stepIcon: { width: 38, height: 38, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: Space.xs },
  stepNum: { ...Typography.micro, color: Palette.textMuted },
  stepTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  stepText: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  trust: { flexDirection: 'row', gap: Space.sm, paddingVertical: Space.lg, marginHorizontal: Layout.screenPadding, paddingHorizontal: Space.sm, borderRadius: Radii.lg, backgroundColor: Palette.primarySoft },
  trustItem: { flex: 1, alignItems: 'center', gap: Space.xxs },
  trustTitle: { ...Typography.caption, fontFamily: Fonts.bold, color: Palette.textPrimary, marginTop: Space.xs, textAlign: 'center' },
  trustText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center' },
  footer: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center', paddingHorizontal: Space.section, fontFamily: Fonts.medium },
});
