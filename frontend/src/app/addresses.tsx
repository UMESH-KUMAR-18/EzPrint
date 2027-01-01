import { router, useFocusEffect } from 'expo-router';
import { MapPinned, MapPinPlus, Pencil, Plus, Star, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeliveryPill } from '@/components/delivery/DeliveryBits';
import { AddressFormSheet, labelIcon } from '@/components/order/AddressFormSheet';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { EmptyState, ScreenHeader } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useDelivery } from '@/context/DeliveryContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { api, type Address } from '@/services/api';

export default function AddressesScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { status } = useAuth();
  const toast = useToast();
  const { addresses, refresh } = useDelivery();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      await refresh();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not load addresses', 'error');
    }
  }, [refresh, toast]);

  useFocusEffect(
    useCallback(() => {
      if (status === 'authed') void load();
      else router.replace({ pathname: '/auth', params: { next: 'back' } });
    }, [status, load])
  );

  // New addresses start on the map (step 1), then the details sheet (step 2).
  const openNew = () => router.push('/location-picker');
  const pinOnMap = (a: Address) => router.push({ pathname: '/location-picker', params: { addressId: String(a.id) } });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Saved addresses" subtitle="Where should your prints land?" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {addresses === null ? (
          [0, 1].map((i) => (
            <View key={i} style={styles.card}>
              <Skeleton width="40%" height={16} />
              <Skeleton width="90%" height={12} />
              <Skeleton width="70%" height={12} />
            </View>
          ))
        ) : addresses.length === 0 ? (
          <EmptyState icon={MapPinPlus} title="No saved addresses" text="Pin your home or office once, and checkout becomes a single tap." actionLabel="Add an address" onAction={openNew} />
        ) : (
          addresses.map((a, i) => {
            const Icon = labelIcon(a.label);
            return (
              <Animated.View key={a.id} entering={FadeInDown.delay(i * Motion.staggerMs).springify()} exiting={FadeOut} layout={LinearTransition.springify()} style={[styles.card, a.is_default && styles.cardDefault]}>
                <View style={styles.cardTop}>
                  <View style={styles.labelIcon}>
                    <Icon size={18} color={Palette.primaryBright} />
                  </View>
                  <Text style={styles.label}>{a.label}</Text>
                  {a.is_default ? (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultText}>Default</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.name}>
                  {a.full_name} · <Text style={Typography.tabularNums}>{a.phone}</Text>
                </Text>
                <Text style={styles.addr}>
                  {[a.line1, a.line2, a.landmark, a.city, a.state].filter(Boolean).join(', ')} – {a.pin_code}
                </Text>
                <DeliveryPill delivery={a.delivery} />
                <View style={styles.actions}>
                  {a.latitude == null ? (
                    <PressableScale onPress={() => pinOnMap(a)} style={styles.action} accessibilityLabel={`Pin ${a.label} address on the map`}>
                      <MapPinned size={15} color={Palette.primaryInk} />
                      <Text style={styles.actionText}>Pin on map</Text>
                    </PressableScale>
                  ) : null}
                  <PressableScale onPress={() => { setEditing(a); setFormOpen(true); }} style={styles.action} accessibilityLabel={`Edit ${a.label} address`}>
                    <Pencil size={15} color={Palette.primaryInk} />
                    <Text style={styles.actionText}>Edit</Text>
                  </PressableScale>
                  {!a.is_default ? (
                    <PressableScale
                      onPress={async () => {
                        try {
                          await api.makeDefaultAddress(a.id);
                          toast.show(`${a.label} is now your default`);
                          void load();
                        } catch (e) {
                          toast.show(e instanceof Error ? e.message : 'Could not update', 'error');
                        }
                      }}
                      style={styles.action}
                      accessibilityLabel={`Make ${a.label} default`}>
                      <Star size={15} color={Palette.primaryInk} />
                      <Text style={styles.actionText}>Set default</Text>
                    </PressableScale>
                  ) : null}
                  <PressableScale onPress={() => setDeleting(a)} style={styles.action} accessibilityLabel={`Delete ${a.label} address`}>
                    <Trash2 size={15} color={Palette.error} />
                    <Text style={[styles.actionText, { color: Palette.error }]}>Delete</Text>
                  </PressableScale>
                </View>
              </Animated.View>
            );
          })
        )}
      </ScrollView>
      {addresses && addresses.length > 0 ? (
        <View style={styles.bar}>
          <Button label="Add new address" icon={<Plus size={18} color={Palette.textInverse} strokeWidth={2.8} />} variant="brand" onPress={openNew} />
        </View>
      ) : null}

      <AddressFormSheet
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        address={editing}
        onSaved={() => void load()}
        onChangePin={() => {
          setFormOpen(false);
          if (editing) pinOnMap(editing);
        }}
      />
      <BottomSheet visible={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete this address?" subtitle={deleting ? `${deleting.label} · ${deleting.line1}` : undefined} scrollable={false}>
        <View style={styles.confirmRow}>
          <Button label="Keep" variant="secondary" style={styles.flex} onPress={() => setDeleting(null)} />
          <Button
            label="Delete"
            variant="danger"
            loading={busy}
            style={styles.flex}
            onPress={async () => {
              if (!deleting) return;
              setBusy(true);
              try {
                await api.deleteAddress(deleting.id);
                toast.show('Address deleted');
                setDeleting(null);
                void load();
              } catch (e) {
                toast.show(e instanceof Error ? e.message : 'Could not delete', 'error');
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

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  content: { padding: Layout.screenPadding, gap: Space.md, paddingBottom: Layout.stickyCheckoutBarHeight + Space.xxl },
  card: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Space.lg, gap: Space.sm, ...Elevation.card },
  cardDefault: { borderColor: Palette.borderStrong },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  labelIcon: { width: 34, height: 34, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  label: { ...Typography.cardTitle, color: Palette.textPrimary, flex: 1 },
  defaultBadge: { backgroundColor: Palette.primarySoft, paddingHorizontal: Space.sm + 2, paddingVertical: Space.xxs, borderRadius: Radii.pill },
  defaultText: { ...Typography.caption, color: Palette.primaryInk },
  name: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  addr: { ...Typography.body, color: Palette.textSecondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, borderTopWidth: 1, borderTopColor: Palette.border, paddingTop: Space.sm, marginTop: Space.xs },
  action: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget, paddingHorizontal: Space.sm, borderRadius: Radii.sm },
  actionText: { ...Typography.caption, color: Palette.primaryInk, fontFamily: Fonts.bold },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: Layout.screenPadding, paddingBottom: Space.xxl, backgroundColor: Palette.surface, ...Elevation.stickyBar },
  confirmRow: { flexDirection: 'row', gap: Space.md },
}));
