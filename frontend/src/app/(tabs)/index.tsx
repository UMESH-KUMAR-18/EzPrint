import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, CloudUpload, LockKeyhole, MapPin, PackageCheck, ReceiptText, RefreshCw, RotateCcw, Route, ShieldCheck, SlidersHorizontal, WifiOff } from 'lucide-react-native';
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

import { AddressPickerSheet } from '@/components/delivery/AddressPickerSheet';
import { DeliveryAlert } from '@/components/delivery/DeliveryBits';
import { BannerCarousel } from '@/components/home/BannerCarousel';
import { LocationHeader } from '@/components/home/LocationHeader';
import { ServiceGrid } from '@/components/home/ServiceGrid';
import { OrderProgress, SlaCountdown } from '@/components/order/OrderBits';
import { Button } from '@/components/ui/Button';
import { SectionTitle, StatusBadge } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Elevation, Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { useAuth } from '@/context/AuthContext';
import { useDelivery } from '@/context/DeliveryContext';
import { useToast } from '@/context/ToastContext';
import { greeting, isActiveOrder, rupees } from '@/lib/format';
import { api, type Banner, type Order, type Service } from '@/services/api';

/** Only claims the product actually guarantees — trust copy must stay literally true. */
const PROMISES = [
  { icon: ShieldCheck, title: 'Secure UPI', text: 'Pay in your own UPI app' },
  { icon: LockKeyhole, title: 'Private files', text: 'Only used for your order' },
  { icon: ReceiptText, title: 'No surprises', text: 'Full bill before you pay' },
  { icon: Route, title: 'Live tracking', text: 'Every step to your door' },
] as const;

const STEPS = [
  { icon: CloudUpload, title: 'Upload your files', text: 'PDFs or photos from Files, WhatsApp or Google Drive.' },
  { icon: SlidersHorizontal, title: 'Pick how you want it', text: 'Colour, sides, binding and copies. The price updates as you choose.' },
  { icon: PackageCheck, title: 'Get it at your door', text: 'Printed and delivered within 24 hours, with live order tracking.' },
];

export default function HomeScreen() {
  const { user, status } = useAuth();
  const { addresses, selected, delivery, blocked, refresh: refreshAddresses } = useDelivery();
  const pin = selected?.pin_code ?? null;
  const [services, setServices] = useState<Service[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  // The latest delivered order, offered as one-tap "Print it again" when nothing is in progress.
  const [lastDelivered, setLastDelivered] = useState<Order | null>(null);
  const [reordering, setReordering] = useState(false);
  const toast = useToast();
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
      setLastDelivered(null);
      return;
    }
    try {
      const orders = await api.orders();
      setActiveOrder(orders.find((o) => isActiveOrder(o.status) || o.status === 'awaiting_payment') ?? null);
      setLastDelivered(orders.find((o) => o.status === 'delivered') ?? null);
    } catch {
      /* non-critical */
    }
  }, [status]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  useEffect(() => {
    void loadBanners();
  }, [loadBanners]);

  // Re-check on focus: the admin may have paused orders or changed areas meanwhile.
  useFocusEffect(
    useCallback(() => {
      void loadActiveOrder();
      refreshAddresses().catch(() => undefined);
    }, [loadActiveOrder, refreshAddresses])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadServices(), loadBanners(), loadActiveOrder(), refreshAddresses().catch(() => undefined)]);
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

  const reorder = (order: Order) => {
    setReordering(true);
    api
      .reorder(order.id)
      .then((next) => router.push({ pathname: '/payment/[id]', params: { id: String(next.id) } }))
      .catch((e: unknown) => toast.show(e instanceof Error ? e.message : 'Could not reorder', 'error'))
      .finally(() => setReordering(false));
  };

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
          {/* First-timers get the whole offer in one line; regulars already know it. */}
          {!activeOrder && !lastDelivered ? (
            <Text style={styles.greetLine}>Documents, photos, stickers and shop prints, at your door within 24 hours.</Text>
          ) : null}
        </Animated.View>

        {selected && blocked && delivery ? (
          <View style={styles.pad}>
            <DeliveryAlert
              address={selected}
              delivery={delivery}
              onChange={() => setSheetOpen(true)}
              onPin={() => router.push({ pathname: '/location-picker', params: { addressId: String(selected.id) } })}
            />
          </View>
        ) : status === 'authed' && !selected && addresses !== null ? (
          // Guests browse freely (the header already offers an address); signed-in customers
          // without one get this nudge, because checkout needs it.
          <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.pad}>
            <PressableScale onPress={() => router.push('/location-picker')} style={styles.pinPrompt}>
              <View style={styles.pinPromptIcon}>
                <MapPin size={20} color={Palette.cta} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.pinPromptTitle}>Add your delivery address</Text>
                <Text style={styles.pinPromptText}>Pin your doorstep on the map to check 24-hour delivery.</Text>
              </View>
            </PressableScale>
          </Animated.View>
        ) : null}

        {/* What's already in motion comes first: an active order, or a one-tap repeat. */}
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
        ) : lastDelivered ? (
          <Animated.View entering={FadeInDown.delay(80).springify()} style={styles.pad}>
            <PressableScale
              accessibilityLabel={`Last order: ${lastDelivered.service_name}. Open order`}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(lastDelivered.id) } })}
              style={styles.againCard}
              scaleTo={0.98}>
              {(() => {
                const v = visualFor(lastDelivered.service_slug);
                const Icon = v.icon;
                return (
                  <View style={[styles.againIcon, { backgroundColor: v.tint }]}>
                    <Icon size={20} color={v.ink} strokeWidth={2.2} />
                  </View>
                );
              })()}
              <View style={styles.flex}>
                <Text style={styles.againTitle}>Print it again</Text>
                <Text style={styles.againMeta} numberOfLines={1}>
                  {lastDelivered.service_name} · {lastDelivered.quote.summary}
                </Text>
              </View>
              <Button
                label="Reorder"
                variant="ghost"
                size="md"
                loading={reordering}
                accessibilityLabel={`Reorder ${lastDelivered.service_name} with the same files and options`}
                icon={<RotateCcw size={16} color={Palette.primary} strokeWidth={2.4} />}
                onPress={() => reorder(lastDelivered)}
              />
            </PressableScale>
          </Animated.View>
        ) : null}

        <View style={styles.pad}>
          <SectionTitle title="Print anything" />
          {offline && !services.length ? (
            <View style={styles.offline}>
              <WifiOff size={28} color={Palette.textMuted} />
              <Text style={styles.offlineTitle}>Can’t reach EzPrint</Text>
              <Text style={styles.offlineText}>
                {__DEV__ ? 'Check your internet, or make sure the backend is running on your network.' : 'Check your internet connection and try again.'}
              </Text>
              <Button label="Try again" variant="ghost" size="md" icon={<RefreshCw size={16} color={Palette.primary} />} onPress={() => { setLoading(true); void loadServices(); }} />
            </View>
          ) : (
            <ServiceGrid services={services} loading={loading} />
          )}
        </View>

        {/* Offers come after the catalogue: first-timers should see everything we print at a glance. */}
        <BannerCarousel banners={banners} loading={bannersLoading} />

        <View style={styles.pad}>
          <SectionTitle title="How EzPrint works" />
          <View style={styles.howCard}>
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              const last = i === STEPS.length - 1;
              return (
                <Animated.View key={step.title} entering={FadeInDown.delay(160 + i * Motion.staggerMs).springify()} style={styles.howRow}>
                  <View style={styles.howRail}>
                    <View style={styles.howIcon}>
                      <Icon size={18} color={Palette.primaryBright} strokeWidth={2.2} />
                    </View>
                    {!last ? <View style={styles.howLine} /> : null}
                  </View>
                  <View style={[styles.howText, !last && styles.howTextGap]}>
                    <Text style={styles.howStep}>STEP {i + 1}</Text>
                    <Text style={styles.howTitle}>{step.title}</Text>
                    <Text style={styles.howBody}>{step.text}</Text>
                  </View>
                </Animated.View>
              );
            })}
          </View>
        </View>

        <View style={styles.pad}>
          <LinearGradient colors={[Palette.primary, Palette.primaryDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.promise}>
            <View style={styles.promiseGlow} pointerEvents="none" />
            <Text style={styles.promiseKicker}>THE EZPRINT PROMISE</Text>
            <Text style={styles.promiseTitle}>Print it tonight.{'\n'}Have it tomorrow.</Text>
            <View style={styles.promiseGrid}>
              {PROMISES.map(({ icon: Icon, title, text }) => (
                <View key={title} style={styles.promiseItem}>
                  <View style={styles.promiseIcon}>
                    <Icon size={16} color={Palette.textInverse} strokeWidth={2.4} />
                  </View>
                  <Text style={styles.promiseItemTitle}>{title}</Text>
                  <Text style={styles.promiseItemText}>{text}</Text>
                </View>
              ))}
            </View>
            <PressableScale accessibilityRole="link" onPress={() => router.push('/help')} style={styles.promiseHelp} scaleTo={0.98}>
              <Text style={styles.promiseHelpText}>Questions? Talk to us</Text>
              <ChevronRight size={16} color={Palette.textInverse} strokeWidth={2.6} />
            </PressableScale>
          </LinearGradient>
        </View>

        <View style={styles.signoff}>
          <View style={styles.brandRow}>
            <View style={styles.logo}>
              <Text style={styles.logoGlyph}>e</Text>
            </View>
            <Text style={styles.brand}>EzPrint</Text>
          </View>
          <Text style={styles.footer}>Made for the night-before, not the night-before-the-night-before.</Text>
        </View>
      </Animated.ScrollView>
      <AddressPickerSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} />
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
  greetLine: { ...Typography.body, color: Palette.textMuted, marginTop: Space.xs },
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
  againCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    paddingLeft: Space.lg,
    borderRadius: Radii.lg,
    backgroundColor: Palette.surface,
    ...Elevation.card,
  },
  againIcon: { width: 40, height: 40, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  againTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  againMeta: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
  activeLabel: { ...Typography.micro, color: Palette.primaryBright, letterSpacing: 0.8 },
  activeTitle: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.xxs },
  offline: { alignItems: 'center', gap: Space.sm, padding: Space.xxl, backgroundColor: Palette.surface, borderRadius: Radii.xl, borderWidth: 1, borderColor: Palette.border },
  offlineTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  offlineText: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center', fontFamily: Fonts.medium, marginBottom: Space.sm },
  howCard: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Space.lg, ...Elevation.card },
  howRow: { flexDirection: 'row', gap: Space.md },
  howRail: { alignItems: 'center', width: 36 },
  howIcon: { width: 36, height: 36, borderRadius: Radii.pill, backgroundColor: Palette.primarySoft, borderWidth: 1, borderColor: Palette.borderStrong, alignItems: 'center', justifyContent: 'center' },
  howLine: { flex: 1, width: 2, borderRadius: Radii.pill, backgroundColor: Palette.border, marginVertical: Space.xs },
  howText: { flex: 1, paddingTop: Space.xxs },
  howTextGap: { paddingBottom: Space.lg },
  howStep: { ...Typography.micro, color: Palette.primaryBright },
  howTitle: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.xxs },
  howBody: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
  promise: { borderRadius: Radii.xl, padding: Space.xl, overflow: 'hidden', gap: Space.md },
  promiseGlow: { position: 'absolute', width: 240, height: 240, borderRadius: Radii.pill, borderWidth: 1, borderColor: Palette.onBrandBorder, right: -80, top: -110 },
  promiseKicker: { ...Typography.micro, color: Palette.inverseMuted, letterSpacing: 1 },
  promiseTitle: { ...Typography.title, fontSize: 22, lineHeight: 27, color: Palette.textInverse, marginTop: -Space.xs },
  promiseGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  promiseItem: {
    width: '48.5%',
    flexGrow: 1,
    flexBasis: '45%',
    padding: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.onBrandGlass,
    borderWidth: 1,
    borderColor: Palette.onBrandBorder,
    gap: Space.xxs,
  },
  promiseIcon: { width: 30, height: 30, borderRadius: Radii.sm, backgroundColor: Palette.onBrandGlass, alignItems: 'center', justifyContent: 'center', marginBottom: Space.xs },
  promiseItemTitle: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.textInverse },
  promiseItemText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.inverseMuted },
  promiseHelp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget, borderRadius: Radii.md, borderWidth: 1, borderColor: Palette.onBrandBorder },
  promiseHelpText: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.textInverse },
  signoff: { alignItems: 'center', gap: Space.sm, paddingTop: Space.sm },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  logo: { width: 26, height: 26, borderRadius: Radii.xs, backgroundColor: Palette.primary, alignItems: 'center', justifyContent: 'center' },
  logoGlyph: { fontFamily: Fonts.extrabold, color: Palette.textInverse, fontSize: 17, lineHeight: 21 },
  brand: { ...Typography.sectionTitle, fontFamily: Fonts.extrabold, color: Palette.textPrimary },
  footer: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center', paddingHorizontal: Space.section, fontFamily: Fonts.medium },
});
