import { router, useFocusEffect } from 'expo-router';
import { ArrowRight, FileText, Image as ImageIcon, LogIn, MapPinPlus, PackageOpen, Plus, ShieldCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddressPickerSheet } from '@/components/delivery/AddressPickerSheet';
import { DeliveryAlert, DeliveryPill } from '@/components/delivery/DeliveryBits';
import { labelIcon } from '@/components/order/AddressFormSheet';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { Button } from '@/components/ui/Button';
import { Card, EmptyState, PulseDot, ScreenHeader } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Elevation, Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { useAuth } from '@/context/AuthContext';
import { shortAddress, useDelivery } from '@/context/DeliveryContext';
import { useOrderDraft } from '@/context/OrderDraftContext';
import { useToast } from '@/context/ToastContext';
import { deliveryPromise, rupees } from '@/lib/format';
import { api } from '@/services/api';

function prefLabel(serviceOptions: { key: string; type: string; choices?: { value: string; label: string }[]; label: string; unit?: string | null }[], key: string, value: string | number) {
  const option = serviceOptions.find((o) => o.key === key);
  if (!option) return String(value);
  if (option.type === 'choice') {
    const label = option.choices?.find((c) => c.value === String(value))?.label ?? String(value);
    // Bare numbers (e.g. "2" pages per side) need their option name to make sense.
    return /^\d+$/.test(label) ? `${label} ${option.label.toLowerCase()}` : label;
  }
  return `${value} ${option.label.toLowerCase()}`;
}

export default function CheckoutScreen() {
  const { status } = useAuth();
  const { draft, setDraft } = useOrderDraft();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // Same address as the home header; the server re-checks delivery when the order is placed.
  const { addresses, selected, delivery, blocked, refresh } = useDelivery();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [placing, setPlacing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (status === 'authed') refresh().catch(() => undefined);
    }, [status, refresh])
  );

  if (!draft) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Checkout" />
        <EmptyState icon={PackageOpen} title="Nothing to check out" text="Pick a service and upload your files to start an order." actionLabel="Browse services" onAction={() => router.replace('/(tabs)')} />
      </SafeAreaView>
    );
  }

  const { service, files, quote, preferences, notes } = draft;
  const v = visualFor(service.slug);
  const ServiceIcon = v.icon;

  async function placeOrder() {
    if (!draft || !selected || blocked) return;
    setPlacing(true);
    try {
      const order = await api.createOrder({
        service_slug: draft.service.slug,
        preferences: draft.preferences,
        upload_ids: draft.files.map((f) => f.uploadId!).filter(Boolean),
        address_id: selected.id,
        notes: draft.notes || null,
      });
      setDraft(null);
      router.replace({ pathname: '/payment/[id]', params: { id: String(order.id) } });
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not place your order', 'error');
    } finally {
      setPlacing(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Checkout" subtitle={`${service.name} · ${quote.summary}`} />
      {status !== 'authed' ? (
        <EmptyState
          icon={LogIn}
          title="Sign in to place your order"
          text="Your files and price are saved. Sign in so we can deliver to you and keep you posted."
          actionLabel="Sign in to continue"
          onAction={() => router.push({ pathname: '/auth', params: { next: 'back' } })}
        />
      ) : (
        <>
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Layout.stickyCheckoutBarHeight + insets.bottom + Space.xxxl }]} showsVerticalScrollIndicator={false}>
            {/* delivery promise: only when it's true for the chosen address */}
            {selected && !blocked ? (
              <Animated.View entering={FadeInDown.springify()} style={styles.promise}>
                <PulseDot />
                <View style={styles.flex}>
                  <Text style={styles.promiseLabel}>{service.upload_kind === 'none' ? 'PICKUP & RETURN WITHIN 24 HRS' : '24-HR SLA ACTIVE'}</Text>
                  <Text style={styles.promiseTitle}>Arrives by {deliveryPromise()}</Text>
                </View>
              </Animated.View>
            ) : null}

            {/* address */}
            <Animated.View entering={FadeInDown.delay(Motion.staggerMs).springify()}>
              <Card style={styles.gap}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardLabel}>DELIVER TO</Text>
                  {addresses && addresses.length > 0 ? (
                    <PressableScale onPress={() => setPickerOpen(true)} style={styles.changeBtn}>
                      <Text style={styles.changeText}>{selected ? 'Change' : 'Choose'}</Text>
                    </PressableScale>
                  ) : null}
                </View>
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
                    <MapPinPlus size={20} color={Palette.primary} />
                    <View style={styles.flex}>
                      <Text style={styles.addAddrTitle}>Add a delivery address</Text>
                      <Text style={styles.addrText}>Pin your doorstep on the map, then add the details.</Text>
                    </View>
                    <Plus size={18} color={Palette.primary} />
                  </PressableScale>
                )}
              </Card>
            </Animated.View>
            {selected && blocked && delivery ? (
              <DeliveryAlert
                address={selected}
                delivery={delivery}
                onChange={() => setPickerOpen(true)}
                onPin={() => router.push({ pathname: '/location-picker', params: { addressId: String(selected.id) } })}
              />
            ) : null}

            {/* summary */}
            <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 2).springify()}>
              <Card style={styles.gap}>
                <Text style={styles.cardLabel}>ORDER SUMMARY</Text>
                <View style={styles.serviceRow}>
                  <View style={[styles.serviceIcon, { backgroundColor: v.tint }]}>
                    <ServiceIcon size={22} color={v.ink} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.addrTitle}>{service.name}</Text>
                    <Text style={styles.addrText}>{quote.summary}</Text>
                  </View>
                </View>
                <View style={styles.chips}>
                  {(quote.preference_labels ?? Object.entries(preferences).map(([k, val]) => prefLabel(service.options as never, k, val))).map(
                    (label, i) => (
                      <Text key={`${i}-${label}`} style={styles.chip}>
                        {label}
                      </Text>
                    )
                  )}
                </View>
                {files.map((f) => (
                  <View key={f.key} style={styles.fileRow}>
                    {f.mimeType === 'application/pdf' ? <FileText size={16} color={Palette.textMuted} /> : <ImageIcon size={16} color={Palette.textMuted} />}
                    <Text style={styles.fileName} numberOfLines={1}>{f.name}</Text>
                    {f.pageCount ? <Text style={[styles.fileMeta, Typography.tabularNums]}>{f.pageCount} pp</Text> : null}
                  </View>
                ))}
                {notes ? <Text style={styles.notes}>“{notes}”</Text> : null}
              </Card>
            </Animated.View>

            {/* bill */}
            <Animated.View entering={FadeInDown.delay(Motion.staggerMs * 3).springify()}>
              <Card style={styles.gap}>
                <Text style={styles.cardLabel}>BILL DETAILS</Text>
                {quote.lines.map((line, i) => (
                  <View key={i} style={styles.rowBetween}>
                    <Text style={styles.billLabel}>{line.label}</Text>
                    <Text style={[styles.billValue, Typography.tabularNums, line.amount < 0 && { color: Palette.slaSuccess }]}>
                      {line.amount < 0 ? `−${rupees(-line.amount)}` : rupees(line.amount)}
                    </Text>
                  </View>
                ))}
                <View style={styles.rowBetween}>
                  <Text style={styles.billLabel}>{quote.delivery_label}</Text>
                  {quote.delivery_fee === 0 ? (
                    <Text style={[styles.billValue, { color: Palette.slaSuccess }]}>FREE</Text>
                  ) : (
                    <Text style={[styles.billValue, Typography.tabularNums]}>{rupees(quote.delivery_fee)}</Text>
                  )}
                </View>
                <View style={styles.divider} />
                <View style={styles.rowBetween}>
                  <Text style={styles.totalLabel}>To pay</Text>
                  <Text style={[styles.totalValue, Typography.tabularNums]}>{rupees(quote.total)}</Text>
                </View>
              </Card>
            </Animated.View>

            <View style={styles.secure}>
              <ShieldCheck size={16} color={Palette.textMuted} />
              <Text style={styles.secureText}>Pay securely with any UPI app on the next step.</Text>
            </View>
          </ScrollView>

          <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
            <View style={styles.flex}>
              <AnimatedPrice paise={quote.total} style={styles.barTotal} />
              <Text style={styles.barSub}>Incl. delivery</Text>
            </View>
            <Button
              label="Place order"
              onPress={() => void placeOrder()}
              loading={placing}
              disabled={!selected || blocked}
              trailing={<ArrowRight size={18} color={Palette.ctaText} strokeWidth={2.6} />}
              style={styles.barBtn}
            />
          </View>
        </>
      )}

      <AddressPickerSheet visible={pickerOpen} onClose={() => setPickerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  gap: { gap: Space.md },
  content: { padding: Layout.screenPadding, gap: Space.md },
  promise: { flexDirection: 'row', alignItems: 'center', gap: Space.md, backgroundColor: Palette.slaSoft, borderRadius: Radii.lg, padding: Space.lg },
  promiseLabel: { ...Typography.micro, color: Palette.slaSuccess, letterSpacing: 0.8 },
  promiseTitle: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.xxs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Space.md },
  cardLabel: { ...Typography.micro, color: Palette.textMuted, letterSpacing: 0.8 },
  changeBtn: { paddingHorizontal: Space.md, minHeight: 32, justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Palette.primarySoft },
  changeText: { ...Typography.caption, color: Palette.primary, fontFamily: Fonts.extrabold },
  addrRow: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  addrIcon: { width: 38, height: 38, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  addrTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  addrText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, marginTop: Space.xxs },
  addAddr: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.borderStrong, backgroundColor: Palette.primarySoft },
  addAddrTitle: { ...Typography.cardTitle, color: Palette.primary },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  serviceIcon: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { ...Typography.caption, color: Palette.primary, backgroundColor: Palette.primarySoft, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.pill, overflow: 'hidden' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  fileName: { ...Typography.caption, color: Palette.textSecondary, flex: 1, fontFamily: Fonts.medium },
  fileMeta: { ...Typography.micro, color: Palette.textMuted },
  notes: { ...Typography.caption, color: Palette.textSecondary, fontStyle: 'italic', fontFamily: Fonts.medium },
  billLabel: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  billValue: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  divider: { height: 1, backgroundColor: Palette.border, borderStyle: 'dashed' },
  totalLabel: { ...Typography.cardTitle, color: Palette.textPrimary },
  totalValue: { ...Typography.price, color: Palette.textPrimary },
  secure: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, justifyContent: 'center' },
  secureText: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: Layout.stickyCheckoutBarHeight, flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Layout.screenPadding, paddingTop: Space.md, backgroundColor: Palette.surface, ...Elevation.stickyBar },
  barTotal: { color: Palette.textPrimary, fontSize: 22 },
  barSub: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  barBtn: { minWidth: 170 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.md, borderWidth: 1.5, borderColor: Palette.border },
  pickRowActive: { borderColor: Palette.primaryBright, backgroundColor: Palette.primarySoft },
  pickRowDisabled: { opacity: 0.6 },
  soon: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: Space.xs },
  soonText: { ...Typography.micro, color: Palette.primaryBright },
});
