import { router, useFocusEffect } from 'expo-router';
import { LogIn, ReceiptText } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OrderCard } from '@/components/order/OrderBits';
import { EmptyState } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Layout, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { isActiveOrder } from '@/lib/format';
import { api, type Order } from '@/services/api';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'unpaid', label: 'Unpaid' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

function matches(order: Order, filter: Filter): boolean {
  if (filter === 'active') return isActiveOrder(order.status);
  if (filter === 'delivered') return order.status === 'delivered';
  if (filter === 'unpaid') return order.status === 'awaiting_payment';
  return true;
}

export default function HistoryScreen() {
  const { status } = useAuth();
  const toast = useToast();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async () => {
    if (status !== 'authed') return;
    try {
      setOrders(await api.orders());
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not load orders', 'error');
      setOrders((current) => current ?? []);
    }
  }, [status, toast]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const visible = useMemo(() => (orders ?? []).filter((o) => matches(o, filter)), [orders, filter]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, (orders ?? []).filter((o) => matches(o, f.key)).length])),
    [orders]
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.head}>
        <Text style={styles.title}>Your orders</Text>
        <Text style={styles.subtitle}>Every print, tracked to your door.</Text>
      </View>

      {status !== 'authed' ? (
        <EmptyState
          icon={LogIn}
          title="Sign in to see your orders"
          text="Your order history and live delivery tracking live here."
          actionLabel="Sign in"
          onAction={() => router.push({ pathname: '/auth', params: { next: 'back' } })}
        />
      ) : (
        <>
          <View style={styles.filters}>
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <PressableScale key={f.key} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => setFilter(f.key)} style={[styles.chip, active && styles.chipActive]}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
                  {orders && counts[f.key] ? (
                    <Text style={[styles.chipCount, active && styles.chipTextActive, Typography.tabularNums]}>{counts[f.key]}</Text>
                  ) : null}
                </PressableScale>
              );
            })}
          </View>
          {orders === null ? (
            <View style={styles.list}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={styles.skeletonCard}>
                  <View style={styles.skeletonRow}>
                    <Skeleton width={46} height={46} radius={Radii.md} />
                    <View style={styles.flex}>
                      <Skeleton width="55%" height={15} />
                      <Skeleton width="80%" height={11} style={{ marginTop: Space.sm }} />
                    </View>
                  </View>
                  <Skeleton width={110} height={22} radius={Radii.pill} />
                </View>
              ))}
            </View>
          ) : (
            <FlatList
              data={visible}
              keyExtractor={(o) => String(o.id)}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  tintColor={Palette.primary}
                  colors={[Palette.primary]}
                  onRefresh={async () => {
                    setRefreshing(true);
                    await load();
                    setRefreshing(false);
                  }}
                />
              }
              renderItem={({ item, index }) => (
                <OrderCard order={item} index={index} onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(item.id) } })} />
              )}
              ListEmptyComponent={
                <EmptyState
                  icon={ReceiptText}
                  title={filter === 'all' ? 'No orders yet' : 'Nothing here'}
                  text={filter === 'all' ? 'Your first print is a few taps away. Upload a PDF and we’ll handle the rest.' : 'No orders match this filter right now.'}
                  actionLabel={filter === 'all' ? 'Start printing' : undefined}
                  onAction={filter === 'all' ? () => router.navigate('/(tabs)') : undefined}
                />
              }
            />
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  head: { paddingHorizontal: Layout.screenPadding, paddingTop: Space.lg, paddingBottom: Space.md },
  title: { ...Typography.heroTitle, color: Palette.textPrimary },
  subtitle: { ...Typography.body, color: Palette.textMuted, marginTop: Space.xxs },
  filters: { flexDirection: 'row', gap: Space.sm, paddingHorizontal: Layout.screenPadding, paddingBottom: Space.md },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.md,
    minHeight: 36,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  chipActive: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  chipText: { ...Typography.caption, color: Palette.textSecondary },
  chipTextActive: { color: Palette.textInverse },
  chipCount: { ...Typography.micro, color: Palette.textMuted },
  list: { paddingHorizontal: Layout.screenPadding, paddingBottom: Layout.tabBarHeight + Space.section + Space.xl, gap: Space.md, flexGrow: 1 },
  skeletonCard: { backgroundColor: Palette.surface, borderRadius: Radii.lg, borderWidth: 1, borderColor: Palette.border, padding: Space.lg, gap: Space.md },
  skeletonRow: { flexDirection: 'row', gap: Space.md, alignItems: 'center' },
});
