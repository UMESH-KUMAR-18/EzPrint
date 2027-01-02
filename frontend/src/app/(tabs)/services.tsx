import { Search, SearchX, Store, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCartBarSpace } from '@/components/cart/CartBits';
import { TileRows } from '@/components/home/ServiceGrid';
import { EmptyState, ErrorState } from '@/components/ui/Common';
import { Skeleton } from '@/components/ui/Skeleton';
import { Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { groupOf, SERVICE_GROUPS } from '@/constants/services';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { api, cachedServices, type Service } from '@/services/api';

function matches(service: Service, query: string): boolean {
  if (!query) return true;
  const haystack = `${service.name} ${service.tagline} ${service.badge ?? ''}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function GridSkeleton({ columns }: { columns: number }) {
  const styles = useStyles();
  return (
    <View style={styles.rows}>
      {[0, 1, 2].map((r) => (
        <View key={r} style={styles.row}>
          {Array.from({ length: columns }, (_, i) => (
            <Skeleton key={i} height={124} radius={Radii.lg} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * The full catalogue. Every active service lives here as the same tiles the dashboard uses,
 * grouped by section and searchable, so the home dashboard can stay short however many we add.
 */
export default function ServicesScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const cartBarSpace = useCartBarSpace();
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 4 : 3;
  const [services, setServices] = useState<Service[]>(() => cachedServices() ?? []);
  const [loading, setLoading] = useState(() => !cachedServices());
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');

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
      SERVICE_GROUPS.map((g) => ({ ...g, items: services.filter((s) => groupOf(s) === g.key && matches(s, q)) })).filter(
        (g) => g.items.length > 0
      ),
    [services, q]
  );

  let body: React.ReactNode;
  if (loading) {
    body = <GridSkeleton columns={columns} />;
  } else if (offline && !services.length) {
    body = (
      <ErrorState
        onRetry={() => {
          setLoading(true);
          void load();
        }}
      />
    );
  } else if (!sections.length) {
    body = (
      <EmptyState
        icon={SearchX}
        title="No services match"
        text={q ? `Nothing for “${q}” yet. Try another word, or browse everything.` : 'Nothing here yet.'}
        actionLabel="Show all services"
        onAction={() => setQuery('')}
      />
    );
  } else {
    // Section heads only earn their space when there is more than one section.
    const showHeads = sections.length > 1;
    let offset = 0;
    body = sections.map((section) => {
      const start = offset;
      offset += section.items.length;
      return (
        <View key={section.key} style={styles.section}>
          {showHeads ? (
            <View style={styles.sectionHead}>
              {section.key === 'business' ? <Store size={16} color={Palette.textSecondary} strokeWidth={2.4} /> : null}
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {section.title}
              </Text>
            </View>
          ) : null}
          <TileRows items={section.items} columns={columns} offset={start} />
        </View>
      );
    });
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: Layout.tabBarHeight + Space.section + Space.xl + cartBarSpace }]}
        stickyHeaderIndices={[1]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={Palette.primaryInk} colors={[Palette.primaryInk]} />}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            All services
          </Text>
        </View>

        {/* Search stays pinned while the grid scrolls. */}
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
        </View>

        <View style={styles.list}>{body}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  content: { },
  header: { paddingHorizontal: Layout.screenPadding, paddingTop: Space.md },
  title: { ...Typography.heroTitle, color: Palette.textPrimary },
  controls: { backgroundColor: Palette.canvas, paddingTop: Space.lg, paddingBottom: Space.md },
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
  list: { paddingHorizontal: Layout.screenPadding, gap: Space.xxl, paddingTop: Space.xs },
  section: { gap: Space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  sectionTitle: { ...Typography.sectionTitle, color: Palette.textPrimary, flexShrink: 1 },
  rows: { gap: Space.md },
  row: { flexDirection: 'row', gap: Space.md },
  cell: { flex: 1 },
}));
