import { router } from 'expo-router';
import { ChevronRight, LayoutGrid, Store, Upload } from 'lucide-react-native';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Elevation, Fonts, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { groupOf, homeServices, priceText, SERVICE_GROUPS, visualFor } from '@/constants/services';
import type { Service } from '@/services/api';

function open(service: Service) {
  router.push({ pathname: '/service/[slug]', params: { slug: service.slug } });
}

function Badge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText} numberOfLines={1}>
        {label.charAt(0).toUpperCase() + label.slice(1).toLowerCase()}
      </Text>
    </View>
  );
}

/** The most-ordered service gets the big card, with its two headline rates and the upload cue. */
function Featured({ service }: { service: Service }) {
  const v = visualFor(service.slug);
  const Icon = v.icon;
  const rates = service.rate_card.slice(0, 2);
  return (
    <Animated.View entering={FadeInDown.springify()}>
      <PressableScale
        accessibilityLabel={`${service.name}. ${service.tagline}. ${priceText(service)}`}
        onPress={() => open(service)}
        style={[styles.featured, { backgroundColor: v.tint }]}>
        <View style={styles.featuredText}>
          {service.badge ? <Badge label={service.badge} /> : null}
          <Text style={styles.featuredTitle}>{service.name}</Text>
          <Text style={styles.featuredTagline}>{service.tagline}</Text>
          {rates.length ? (
            <View style={styles.rates}>
              {rates.map((r) => (
                <View key={r.label}>
                  <Text style={styles.rateLabel}>{r.label}</Text>
                  <Text style={[styles.rateValue, Typography.tabularNums]}>{r.value}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {service.upload_kind === 'pdf' ? (
            <View style={styles.uploadChip}>
              <Upload size={14} color={Palette.ctaText} strokeWidth={2.8} />
              <Text style={styles.uploadChipText}>Upload PDF</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.featuredIcon}>
          <Icon size={40} color={v.ink} strokeWidth={1.8} />
        </View>
      </PressableScale>
    </Animated.View>
  );
}

/** Compact category tile: icon, name, "from ₹X". Sized so three fit across a 360dp phone. */
function Tile({ service, index }: { service: Service; index: number }) {
  const v = visualFor(service.slug);
  const Icon = v.icon;
  return (
    <Animated.View entering={FadeInDown.delay((index + 1) * (Motion.staggerMs / 2)).springify()} style={styles.cell}>
      <PressableScale
        accessibilityLabel={`${service.name}. ${service.tagline}. ${priceText(service)}`}
        onPress={() => open(service)}
        style={styles.tile}>
        <View style={[styles.tileIcon, { backgroundColor: v.tint }]}>
          <Icon size={22} color={v.ink} strokeWidth={2} />
        </View>
        <Text style={styles.tileTitle} numberOfLines={3}>
          {service.name}
        </Text>
        {service.price_from ? (
          <Text style={styles.from} numberOfLines={1}>
            from <Text style={[styles.fromValue, Typography.tabularNums]}>{service.price_from}</Text>
          </Text>
        ) : service.rate_card[0] ? (
          <Text style={[styles.fromValue, Typography.tabularNums]} numberOfLines={1}>
            {service.rate_card[0].value}
          </Text>
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

function TileRows({ items, columns, offset }: { items: Service[]; columns: number; offset: number }) {
  const rows: Service[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={styles.rows}>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((service, c) => (
            <Tile key={service.slug} service={service} index={offset + r * columns + c} />
          ))}
          {/* Empty cells keep a short last row aligned to the grid. */}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap-${i}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** The way into the full catalogue, so the dashboard stays short however many services we add. */
function SeeAll({ count }: { count: number }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`See all ${count} services`}
      onPress={() => router.navigate('/services')}
      style={styles.seeAll}
      scaleTo={0.98}>
      <View style={styles.seeAllIcon}>
        <LayoutGrid size={20} color={Palette.primaryBright} strokeWidth={2.2} />
      </View>
      <View style={styles.seeAllText}>
        <Text style={styles.seeAllTitle}>See all services</Text>
        <Text style={[styles.seeAllSub, Typography.tabularNums]}>All {count} services, with prices</Text>
      </View>
      <ChevronRight size={20} color={Palette.primaryBright} strokeWidth={2.4} />
    </PressableScale>
  );
}

/** Home dashboard: the featured service, a few hand-picked tiles per section, then "See all". */
export function ServiceGrid({ services, loading }: { services: Service[]; loading: boolean }) {
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 4 : 3;

  if (loading) {
    return (
      <View style={styles.grid}>
        <Skeleton height={148} radius={Radii.lg} />
        {[0, 1].map((r) => (
          <View key={r} style={styles.row}>
            {Array.from({ length: columns }, (_, i) => (
              <Skeleton key={i} height={124} radius={Radii.lg} style={styles.cell} />
            ))}
          </View>
        ))}
      </View>
    );
  }

  const [featured, ...rest] = homeServices(services);
  if (!featured) return null;
  const groups = SERVICE_GROUPS.map((g) => ({
    ...g,
    items: rest.filter((s) => groupOf(s) === g.key),
  })).filter((g) => g.items.length > 0);
  // Section heads only earn their space when there is more than one section.
  const showHeads = groups.length > 1;
  // Index of each group's first tile, so the entrance stagger runs on across sections.
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.items.length, 0));

  return (
    <View style={styles.grid}>
      <Featured service={featured} />
      {groups.map((g, gi) => {
        const start = starts[gi];
        return (
          <View key={g.key} style={styles.group}>
            {showHeads ? (
              <View style={styles.groupHead}>
                <View style={styles.groupTitleRow}>
                  {g.key === 'business' ? <Store size={16} color={Palette.textSecondary} strokeWidth={2.4} /> : null}
                  <Text style={styles.groupTitle}>{g.title}</Text>
                </View>
              </View>
            ) : null}
            <TileRows items={g.items} columns={columns} offset={start} />
          </View>
        );
      })}
      <SeeAll count={services.length} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: Space.lg },
  group: { gap: Space.md },
  groupHead: { gap: Space.xxs, marginTop: Space.xs },
  groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  groupTitle: { ...Typography.cardTitle, color: Palette.textSecondary },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    paddingLeft: Space.lg,
    borderRadius: Radii.lg,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
  },
  seeAllIcon: { width: 40, height: 40, borderRadius: Radii.md, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  seeAllText: { flex: 1, gap: Space.xxs },
  seeAllTitle: { ...Typography.cardTitle, color: Palette.primary },
  seeAllSub: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  rows: { gap: Space.md },
  row: { flexDirection: 'row', gap: Space.md },
  cell: { flex: 1 },
  featured: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.lg,
    padding: Space.xl,
    gap: Space.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.borderStrong,
  },
  featuredText: { flex: 1, gap: Space.xs },
  featuredTitle: { ...Typography.title, color: Palette.primary },
  featuredTagline: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium },
  rates: { flexDirection: 'row', gap: Space.lg, marginTop: Space.xs },
  rateLabel: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  rateValue: { ...Typography.cardTitle, fontFamily: Fonts.extrabold, color: Palette.textPrimary },
  featuredIcon: {
    width: 76,
    height: 76,
    borderRadius: Radii.xl,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-6deg' }],
    ...Elevation.card,
  },
  uploadChip: {
    marginTop: Space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    alignSelf: 'flex-start',
    backgroundColor: Palette.cta,
    paddingHorizontal: Space.md,
    paddingVertical: Space.xs + 2,
    borderRadius: Radii.pill,
  },
  uploadChipText: { ...Typography.micro, color: Palette.ctaText },
  tile: {
    flex: 1,
    minHeight: 124,
    borderRadius: Radii.lg,
    padding: Space.md,
    gap: Space.sm,
    backgroundColor: Palette.surface,
    ...Elevation.card,
  },
  tileIcon: { width: 44, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  // flexGrow pushes the price to the bottom so prices line up across a row.
  tileTitle: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.textPrimary, flexGrow: 1 },
  from: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  fromValue: { ...Typography.label, fontFamily: Fonts.extrabold, color: Palette.textPrimary },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.surface,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
  },
  badgeText: { ...Typography.micro, color: Palette.primary, letterSpacing: 0.2 },
});
