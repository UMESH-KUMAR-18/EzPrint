import { router } from 'expo-router';
import { ChevronRight, RefreshCw, Search, SearchX, Store, WifiOff, X } from 'lucide-react-native';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Elevation, Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { groupOf, priceText, SERVICE_GROUPS, visualFor } from '@/constants/services';
import { api, cachedServices, type Service } from '@/services/api';

type Filter = 'all' | (typeof SERVICE_GROUPS)[number]['key'];

function matches(service: Service, query: string): boolean {
  if (!query) return true;
  const haystack = `${service.name} ${service.tagline} ${service.badge ?? ''}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/** One catalogue row: icon, name (+ badge), what it's for, and the live starting price. */
function ServiceRow({ service, index }: { service: Service; index: number }) {
  const v = visualFor(service.slug);
  const Icon = v.icon;
  const price = priceText(service);
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * (Motion.staggerMs / 2)).springify()}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${service.name}. ${service.tagline}. ${price}`}
        onPress={() => router.push({ pathname: '/service/[slug]', params: { slug: service.slug } })}
        style={styles.row}
        scaleTo={0.98}>
        <View style={[styles.rowIcon, { backgroundColor: v.tint }]}>
          <Icon size={22} color={v.ink} strokeWidth={2} />
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {service.name}
          </Text>
          <Text style={styles.rowTagline} numberOfLines={2}>
            {service.tagline}
          </Text>
          <View style={styles.rowMeta}>
            {price ? <Text style={[styles.rowPrice, Typography.tabularNums]}>{price}</Text> : null}
            {service.badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText} numberOfLines={1}>
                  {service.badge}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        <ChevronRight size={18} color={Palette.textMuted} strokeWidth={2.4} />
      </PressableScale>
    </Animated.View>
  );
}

function ListSkeleton() {
  return (
    <View style={styles.card}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Fragment key={i}>
          {i > 0 ? <View style={styles.separator} /> : null}
          <View style={styles.row}>
            <Skeleton width={44} height={44} radius={Radii.md} />
            <View style={styles.rowText}>
              <Skeleton width="55%" height={14} />
              <Skeleton width="85%" height={10} style={{ marginTop: Space.sm }} />
              <Skeleton width="30%" height={10} style={{ marginTop: Space.sm }} />
            </View>
          </View>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * The full catalogue. Every active service lives here, grouped by section, searchable and
 * filterable, so the home dashboard can stay short however many services (or templates) we add.
 */
export default function ServicesScreen() {
  const [services, setServices] = useState<Service[]>(() => cachedServices() ?? []);
  const [loading, setLoading] = useState(() => !cachedServices());
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(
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

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const q = query.trim();
  const sections = useMemo(
    () =>
      SERVICE_GROUPS.filter((g) => filter === 'all' || g.key === filter)
        .map((g) => ({ ...g, items: services.filter((s) => groupOf(s) === g.key && matches(s, q)) }))
        .filter((g) => g.items.length > 0),
    [services, filter, q]
  );
  const counts = useMemo(() => {
    const out: Record<Filter, number> = { all: services.length, everyday: 0, business: 0 };
    for (const s of services) out[groupOf(s)] += 1;
    return out;
  }, [services]);
  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' },
    ...SERVICE_GROUPS.filter((g) => counts[g.key] > 0).map((g) => ({ value: g.key, label: g.short })),
  ];

  let body: React.ReactNode;
  if (loading) {
    body = <ListSkeleton />;
  } else if (offline && !services.length) {
    body = (
      <View style={styles.offline}>
        <WifiOff size={28} color={Palette.textMuted} />
        <Text style={styles.offlineTitle}>Can’t reach EzPrint</Text>
        <Text style={styles.offlineText}>Check your internet connection and try again.</Text>
        <Button
          label="Try again"
          variant="ghost"
          size="md"
          icon={<RefreshCw size={16} color={Palette.primary} />}
          onPress={() => {
            setLoading(true);
            void load();
          }}
        />
      </View>
    );
  } else if (!sections.length) {
    body = (
      <EmptyState
        icon={SearchX}
        title="No services match"
        text={q ? `Nothing for “${q}” yet. Try another word, or browse everything.` : 'Nothing in this section yet.'}
        actionLabel="Show all services"
        onAction={() => {
          setQuery('');
          setFilter('all');
        }}
      />
    );
  } else {
    let index = 0;
    body = sections.map((section) => (
      <View key={section.key} style={styles.section}>
        <View style={styles.sectionHead}>
          {section.key === 'business' ? <Store size={16} color={Palette.textSecondary} strokeWidth={2.4} /> : null}
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {section.title}
          </Text>
          <Text style={[styles.sectionCount, Typography.tabularNums]}>{section.items.length}</Text>
        </View>
        <View style={styles.card}>
          {section.items.map((service, i) => (
            <Fragment key={service.slug}>
              {i > 0 ? <View style={styles.separator} /> : null}
              <ServiceRow service={service} index={index++} />
            </Fragment>
          ))}
        </View>
      </View>
    ));
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        stickyHeaderIndices={[1]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={Palette.primary} colors={[Palette.primary]} />}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            All services
          </Text>
          <Text style={[styles.subtitle, Typography.tabularNums]}>
            {services.length ? `${services.length} ways to print, delivered to your door within 24 hours.` : 'Everything we print, delivered to your door within 24 hours.'}
          </Text>
        </View>

        {/* Search + section filters stay pinned while the list scrolls. */}
        <View style={styles.controls}>
          <View style={styles.search}>
            <Search size={18} color={Palette.textMuted} strokeWidth={2.4} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search services"
              placeholderTextColor={Palette.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search services"
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={Space.md} onPress={() => setQuery('')}>
                <X size={18} color={Palette.textMuted} strokeWidth={2.4} />
              </Pressable>
            ) : null}
          </View>
          {filters.length > 2 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {filters.map((f) => {
                const selected = f.value === filter;
                return (
                  <PressableScale
                    key={f.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${f.label}, ${counts[f.value]} services`}
                    hapticKind={selected ? 'none' : 'pill'}
                    onPress={() => setFilter(f.value)}
                    style={[styles.chip, selected && styles.chipOn]}>
                    <Text style={[styles.chipText, selected && styles.chipTextOn]}>{f.label}</Text>
                    <Text style={[styles.chipCount, selected && styles.chipTextOn, Typography.tabularNums]}>{counts[f.value]}</Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
          ) : null}
        </View>

        <View style={styles.list}>{body}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  content: { paddingBottom: Layout.tabBarHeight + Space.section + Space.xl },
  header: { paddingHorizontal: Layout.screenPadding, paddingTop: Space.md, gap: Space.xs },
  title: { ...Typography.heroTitle, color: Palette.textPrimary },
  subtitle: { ...Typography.body, color: Palette.textMuted },
  controls: { backgroundColor: Palette.canvas, paddingTop: Space.lg, paddingBottom: Space.md, gap: Space.md },
  search: {
    marginHorizontal: Layout.screenPadding,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    height: Layout.buttonHeight,
    paddingHorizontal: Space.lg,
    borderRadius: Radii.md,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  searchInput: { flex: 1, ...Typography.body, color: Palette.textPrimary, paddingVertical: 0 },
  chips: { paddingHorizontal: Layout.screenPadding, gap: Space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs + 2,
    minHeight: Layout.minTouchTarget - Space.sm,
    paddingHorizontal: Space.md + 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  chipOn: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  chipText: { ...Typography.label, color: Palette.textSecondary },
  chipCount: { ...Typography.caption, color: Palette.textMuted },
  chipTextOn: { color: Palette.textInverse },
  list: { paddingHorizontal: Layout.screenPadding, gap: Space.xxl, paddingTop: Space.xs },
  section: { gap: Space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  sectionTitle: { ...Typography.sectionTitle, color: Palette.textPrimary, flexShrink: 1 },
  sectionCount: { ...Typography.label, color: Palette.textMuted, marginLeft: Space.xxs },
  card: { backgroundColor: Palette.surface, borderRadius: Radii.lg, overflow: 'hidden', ...Elevation.card },
  separator: { height: 1, backgroundColor: Palette.border, marginLeft: Space.lg + 44 + Space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.lg, backgroundColor: Palette.surface },
  rowIcon: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: Space.xxs },
  rowTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  rowMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.xxs },
  rowTagline: { ...Typography.caption, fontFamily: Fonts.regular, color: Palette.textMuted },
  rowPrice: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.textPrimary },
  badge: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, backgroundColor: Palette.primarySoft },
  badgeText: { ...Typography.micro, color: Palette.primary, letterSpacing: 0.2 },
  offline: { alignItems: 'center', gap: Space.sm, padding: Space.xxl, backgroundColor: Palette.surface, borderRadius: Radii.xl, borderWidth: 1, borderColor: Palette.border },
  offlineTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  offlineText: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center', fontFamily: Fonts.medium, marginBottom: Space.sm },
});
