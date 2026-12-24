import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, CloudUpload, MapPin, PackageCheck, RefreshCw, RotateCcw, SlidersHorizontal, WifiOff } from 'lucide-react-native';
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
import { GreetingHero } from '@/components/home/GreetingHero';
import { Signoff, TrustStrip } from '@/components/home/HomeFooter';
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
import { isActiveOrder, rupees } from '@/lib/format';
import { printAgain } from '@/lib/printAgain';
import { api, cachedServices, type Banner, type Order, type Service } from '@/services/api';

const STEPS = [
  { icon: CloudUpload, title: 'Upload your files', text: 'PDFs or photos from Files, WhatsApp or Google Drive.' },
  { icon: SlidersHorizontal, title: 'Pick how you want it', text: 'Colour, sides, binding and copies. The price updates as you choose.' },
  { icon: PackageCheck, title: 'Get it at your door', text: 'Printed and delivered within 24 hours, with live order tracking.' },
];

export default function HomeScreen() {
  const { user, status } = useAuth();
  const { addresses, selected, delivery, blocked, refresh: refreshAddresses } = useDelivery();
  const pin = selected?.pin_code ?? null;
  // The launch screen prefetches the catalogue, so home usually paints complete on first frame.
  const [services, setServices] = useState<Service[]>(() => cachedServices() ?? []);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  // The latest delivered order, offered as "Print it again" (same options) when nothing is in progress.
  const [lastDelivered, setLastDelivered] = useState<Order | null>(null);
  const [loading, setLoading] = useState(() => !cachedServices());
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
    if (!cachedServices()) void loadServices();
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
        <GreetingHero name={firstName} intro={!activeOrder && !lastDelivered} />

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
                accessibilityLabel={`Reorder ${lastDelivered.service_name} with the same options`}
                icon={<RotateCcw size={16} color={Palette.primary} strokeWidth={2.4} />}
                onPress={() => printAgain(lastDelivered)}
              />
            </PressableScale>
          </Animated.View>
        ) : null}

        <View style={styles.pad}>
          <SectionTitle
            title="Print anything"
            action={
              services.length ? (
                <PressableScale accessibilityRole="link" accessibilityLabel="See all services" onPress={() => router.navigate('/services')} style={styles.seeAllLink} scaleTo={0.95}>
                  <Text style={styles.seeAllLinkText}>See all</Text>
                  <ChevronRight size={16} color={Palette.primaryBright} strokeWidth={2.6} />
                </PressableScale>
              ) : null
            }
          />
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

        <TrustStrip services={services} />
        <Signoff />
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
  seeAllLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: Layout.minTouchTarget, paddingLeft: Space.sm },
  seeAllLinkText: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.primaryBright },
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
});
