import { router, useFocusEffect } from 'expo-router';
import { ArrowRight, MapPinPlus, Plus, ShieldCheck, ShoppingCart, Truck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartItemCard } from '@/components/cart/CartItemCard';
import { AddressPickerSheet } from '@/components/delivery/AddressPickerSheet';
import { DeliveryAlert, DeliveryPill } from '@/components/delivery/DeliveryBits';
import { labelIcon } from '@/components/order/AddressFormSheet';
import { BillSummary } from '@/components/order/BillSummary';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardLabel, EmptyState, ErrorState, PulseDot, ScreenHeader, StickyBar } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { FilePreviewModal } from '@/components/upload/FilePreviewModal';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { MAX_CART_ITEMS, toOrderItem, useCart, type CartItem } from '@/context/CartContext';
import { shortAddress, useDelivery } from '@/context/DeliveryContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { deliveryPromise, rupees } from '@/lib/format';
import { api } from '@/services/api';

/** The cart and checkout in one: what you're printing, where it goes, one bill, one payment. */
export default function CartScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { status } = useAuth();
  const { items, quote, priceOf, pricing, priceError, remove, clear, refresh: refreshPrices } = useCart();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // Same address as the home header; the server re-checks delivery when the order is placed.
  const { addresses, selected, delivery, blocked, refresh } = useDelivery();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [preview, setPreview] = useState<{ itemId: string; fileKey: string } | null>(null);
  const [removing, setRemoving] = useState<CartItem | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const signedIn = status === 'authed';

  useFocusEffect(
    useCallback(() => {
      // Rates, paused services and delivery areas may have changed since the cart was filled.
      refreshPrices();
      if (signedIn) refresh().catch(() => undefined);
    }, [signedIn, refresh, refreshPrices])
  );

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const addMore = () => router.dismissTo('/(tabs)/services');

  if (!items.length && !placing) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Your cart" onBack={goBack} />
        <EmptyState icon={ShoppingCart} title="Your cart is empty" text="Add one service or several, then pay for everything together." actionLabel="Browse services" onAction={addMore} />
      </SafeAreaView>
    );
  }

  const broken = items.some((i) => priceOf(i.id)?.error);
  const previewItem = items.find((i) => i.id === preview?.itemId);

  async function placeOrder() {
    if (!selected || blocked) return;
    setPlacing(true);
    try {
      const order = await api.createOrder({ items: items.map(toOrderItem), address_id: selected.id });
      router.replace({ pathname: '/payment/[id]', params: { id: String(order.id) } });
      // Still "placing", so the empty cart never flashes before the payment screen arrives.
      clear();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not place your order', 'error');
      refreshPrices();
      setPlacing(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Your cart" subtitle={`${items.length} ${items.length === 1 ? 'item' : 'items'}`} onBack={goBack} />
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Layout.stickyCheckoutBarHeight + insets.bottom + Space.xxxl }]} showsVerticalScrollIndicator={false}>
            {/* delivery promise: only when it's true for the chosen address */}
            {signedIn && selected && !blocked ? (
              <Animated.View entering={FadeInDown.springify()} style={styles.promise}>
                <PulseDot />
                <View style={styles.flex}>
                  <Text style={styles.promiseLabel}>24-HR SLA ACTIVE</Text>
                  <Text style={styles.promiseTitle}>Arrives by {deliveryPromise()}</Text>
                </View>
              </Animated.View>
            ) : null}

            {/* items */}
            {items.map((item, i) => (
              <Animated.View key={item.id} entering={FadeInDown.delay(Math.min(i, 4) * Motion.staggerMs).springify()} exiting={FadeOut.duration(Motion.fastTransitionMs)} layout={LinearTransition.springify()}>
                <CartItemCard
                  item={item}
                  price={priceOf(item.id)}
                  onPreview={(file) => setPreview({ itemId: item.id, fileKey: file.key })}
                  onEdit={() => router.push({ pathname: '/service/[slug]', params: { slug: item.service.slug, item: item.id } })}
                  onRemove={() => {
                    setRemoving(item);
                    setRemoveOpen(true);
                  }}
                />
              </Animated.View>
            ))}
            {items.length < MAX_CART_ITEMS ? (
              <PressableScale onPress={addMore} style={styles.addAddr} accessibilityLabel="Add another service">
                <Plus size={20} color={Palette.primaryInk} strokeWidth={2.5} />
                <View style={styles.flex}>
                  <Text style={styles.addAddrTitle}>Add another service</Text>
                  <Text style={styles.addrText}>Everything arrives together, with one delivery charge.</Text>
                </View>
              </PressableScale>
            ) : null}

            {/* address */}
            {signedIn ? (
            <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 2).springify()}>
              <Card style={styles.gap}>
                <CardLabel
                  right={
                    addresses && addresses.length > 0 ? (
                      <PressableScale onPress={() => setPickerOpen(true)} style={styles.changeBtn} hitSlop={Space.sm} accessibilityLabel={selected ? 'Change delivery address' : 'Choose delivery address'}>
                        <Text style={styles.changeText}>{selected ? 'Change' : 'Choose'}</Text>
                      </PressableScale>
                    ) : undefined
                  }>
                  Deliver to
                </CardLabel>
                {addresses === null ? (
                  <>
                    <Skeleton width="45%" height={15} />
                    <Skeleton width="90%" height={12} />
                  </>
                ) : selected ? (
                  <View style={styles.addrRow}>
                    <View style={styles.addrIcon}>
                      {(() => {
                        const Icon = labelIcon(selected.label);
                        return <Icon size={18} color={Palette.primaryBright} />;
                      })()}
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.addrTitle}>
                        {selected.label} · {selected.full_name}
                      </Text>
                      <Text style={styles.addrText} numberOfLines={2}>
                        {shortAddress(selected)} – {selected.pin_code}
                      </Text>
                      <Text style={[styles.addrText, Typography.tabularNums]}>{selected.phone}</Text>
                      <DeliveryPill delivery={selected.delivery} />
                    </View>
                  </View>
                ) : (
                  <PressableScale onPress={() => router.push('/location-picker')} style={styles.addAddr}>
                    <MapPinPlus size={20} color={Palette.primaryInk} />
                    <View style={styles.flex}>
                      <Text style={styles.addAddrTitle}>Add a delivery address</Text>
                      <Text style={styles.addrText}>Pin your doorstep on the map, then add the details.</Text>
                    </View>
                    <Plus size={18} color={Palette.primaryInk} />
                  </PressableScale>
                )}
              </Card>
            </Animated.View>
            ) : null}
            {signedIn && selected && blocked && delivery ? (
              <DeliveryAlert
                address={selected}
                delivery={delivery}
                onChange={() => setPickerOpen(true)}
                onPin={() => router.push({ pathname: '/location-picker', params: { addressId: String(selected.id) } })}
              />
            ) : null}

            {/* bill */}
            {quote ? (
              <View style={pricing && styles.dimmed}>
                <BillSummary quote={quote} />
              </View>
            ) : priceError ? (
              <ErrorState text="We couldn’t load your prices. Check your connection and try again." onRetry={refreshPrices} />
            ) : pricing ? (
              <Skeleton height={150} radius={Radii.lg} />
            ) : null}
            {quote && quote.delivery_fee > 0 && quote.free_delivery_above ? (
              <View style={styles.secure}>
                <Truck size={16} color={Palette.primaryInk} />
                <Text style={[styles.secureText, Typography.tabularNums, { color: Palette.primaryInk }]}>Add {rupees(quote.free_delivery_above - quote.subtotal)} more for free delivery</Text>
              </View>
            ) : null}

            <View style={styles.secure}>
              <ShieldCheck size={16} color={Palette.textMuted} />
              <Text style={styles.secureText}>Pay once for everything, with any UPI app.</Text>
            </View>
          </ScrollView>

          <StickyBar>
            <View style={styles.flex}>
              {quote ? <AnimatedPrice paise={quote.total} dimmed={pricing} style={styles.barTotal} /> : pricing && !priceError ? <Skeleton width={80} height={22} /> : null}
              <Text style={[styles.barSub, broken && { color: Palette.error }]} numberOfLines={2}>
                {broken ? 'Fix or remove the marked item' : quote || pricing ? 'Incl. delivery' : ''}
              </Text>
            </View>
            <Button
              label={signedIn ? 'Place order' : 'Sign in to order'}
              onPress={() => (signedIn ? void placeOrder() : router.push({ pathname: '/auth', params: { next: 'back' } }))}
              loading={placing || status === 'loading'}
              disabled={!quote || pricing || broken || (signedIn && (!selected || blocked))}
              trailing={<ArrowRight size={18} color={Palette.ctaText} strokeWidth={2.6} />}
              style={styles.barBtn}
            />
          </StickyBar>

      <FilePreviewModal file={previewItem?.files.find((f) => f.key === preview?.fileKey) ?? null} files={previewItem?.files ?? []} onClose={() => setPreview(null)} />
      <BottomSheet visible={removeOpen} onClose={() => setRemoveOpen(false)} title={`Remove ${removing?.service.name ?? 'this item'}?`} subtitle="Its files and options will be taken out of your cart." scrollable={false}>
        <View style={styles.confirmRow}>
          <Button label="Keep it" variant="secondary" style={styles.flex} onPress={() => setRemoveOpen(false)} />
          <Button
            label="Remove"
            variant="danger"
            style={styles.flex}
            onPress={() => {
              if (removing) remove(removing.id);
              setRemoveOpen(false);
            }}
          />
        </View>
      </BottomSheet>
      <AddressPickerSheet visible={pickerOpen} onClose={() => setPickerOpen(false)} />
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  gap: { gap: Space.md },
  content: { padding: Layout.screenPadding, gap: Space.md },
  promise: { flexDirection: 'row', alignItems: 'center', gap: Space.md, backgroundColor: Palette.slaSoft, borderRadius: Radii.lg, padding: Space.lg },
  promiseLabel: { ...Typography.micro, color: Palette.slaSuccess, letterSpacing: 0.8 },
  promiseTitle: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.xxs },
  changeBtn: { paddingHorizontal: Space.md, minHeight: 32, justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Palette.primarySoft },
  changeText: { ...Typography.caption, color: Palette.primaryInk, fontFamily: Fonts.extrabold },
  addrRow: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  addrIcon: { width: 38, height: 38, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  addrTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  addrText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, marginTop: Space.xxs },
  addAddr: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.borderStrong, backgroundColor: Palette.primarySoft },
  addAddrTitle: { ...Typography.cardTitle, color: Palette.primaryInk },
  secure: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, justifyContent: 'center' },
  secureText: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  dimmed: { opacity: 0.5 },
  confirmRow: { flexDirection: 'row', gap: Space.md },
  barTotal: { color: Palette.textPrimary },
  barSub: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  barBtn: { minWidth: 170 },
}));
