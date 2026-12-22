import { router } from 'expo-router';
import { ArrowRight, Upload } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Elevation, Fonts, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import type { Service } from '@/services/api';

function open(service: Service) {
  router.push({ pathname: '/service/[slug]', params: { slug: service.slug } });
}

function Badge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{label.toUpperCase()}</Text>
    </View>
  );
}

export function ServiceGrid({ services, loading }: { services: Service[]; loading: boolean }) {
  if (loading) {
    return (
      <View style={styles.grid}>
        <Skeleton height={124} radius={Radii.lg} />
        <View style={styles.row}>
          {[0, 1].map((i) => (
            <Skeleton key={i} height={140} radius={Radii.lg} style={styles.half} />
          ))}
        </View>
        <View style={styles.row}>
          {[0, 1].map((i) => (
            <Skeleton key={i} height={140} radius={Radii.lg} style={styles.half} />
          ))}
        </View>
      </View>
    );
  }

  const [featured, ...rest] = services;
  if (!featured) return null;
  const fv = visualFor(featured.slug);
  const FeaturedIcon = fv.icon;
  const rows: Service[][] = [];
  for (let i = 0; i < rest.length; i += 2) rows.push(rest.slice(i, i + 2));

  return (
    <View style={styles.grid}>
      <Animated.View entering={FadeInDown.delay(0).springify()}>
        <PressableScale
          accessibilityLabel={`${featured.name}. ${featured.tagline}`}
          onPress={() => open(featured)}
          style={[styles.featured, { backgroundColor: fv.tint }]}>
          <View style={styles.featuredText}>
            {featured.badge ? <Badge label={featured.badge} /> : null}
            <Text style={styles.featuredTitle}>{featured.name}</Text>
            <Text style={styles.tagline}>{featured.tagline}</Text>
            {featured.upload_kind === 'pdf' ? (
              <View style={styles.uploadChip}>
                <Upload size={14} color={Palette.ctaText} strokeWidth={2.8} />
                <Text style={styles.uploadChipText}>Upload PDF</Text>
              </View>
            ) : null}
          </View>
          <View style={[styles.featuredIcon, { backgroundColor: Palette.surface }]}>
            <FeaturedIcon size={40} color={fv.ink} strokeWidth={1.8} />
          </View>
        </PressableScale>
      </Animated.View>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((service, c) => {
            const v = visualFor(service.slug);
            const Icon = v.icon;
            return (
              <Animated.View
                key={service.slug}
                entering={FadeInDown.delay((r * 2 + c + 1) * Motion.staggerMs).springify()}
                style={styles.half}>
                <PressableScale
                  accessibilityLabel={`${service.name}. ${service.tagline}`}
                  onPress={() => open(service)}
                  style={styles.tile}>
                  <View style={styles.tileTop}>
                    <View style={[styles.tileIcon, { backgroundColor: v.tint }]}>
                      <Icon size={26} color={v.ink} strokeWidth={2} />
                    </View>
                    {service.badge ? <Badge label={service.badge} /> : null}
                  </View>
                  <View>
                    <Text style={styles.tileTitle} numberOfLines={2}>
                      {service.name}
                    </Text>
                    <View style={styles.tileFoot}>
                      <Text style={styles.tileTagline} numberOfLines={1}>
                        {service.upload_kind === 'none' ? 'Doorstep pickup' : service.tagline}
                      </Text>
                      <ArrowRight size={14} color={Palette.textMuted} strokeWidth={2.4} />
                    </View>
                  </View>
                </PressableScale>
              </Animated.View>
            );
          })}
          {row.length === 1 ? <View style={styles.half} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: Space.md },
  row: { flexDirection: 'row', gap: Space.md },
  half: { flex: 1 },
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
  tagline: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium },
  featuredIcon: {
    width: 76,
    height: 76,
    borderRadius: Radii.xl,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-6deg' }],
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
    borderRadius: Radii.lg,
    padding: Space.lg,
    minHeight: 136,
    justifyContent: 'space-between',
    backgroundColor: Palette.surface,
    ...Elevation.card,
  },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  tileIcon: {
    width: 46,
    height: 46,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: { ...Typography.cardTitle, color: Palette.textPrimary, marginTop: Space.md },
  tileFoot: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: Space.xxs },
  tileTagline: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, flex: 1 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.ctaSoft,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
  },
  badgeText: { ...Typography.micro, color: Palette.cta, letterSpacing: 0.8 },
});
