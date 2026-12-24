import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { BadgeIndianRupee, ChevronRight, Heart, ShieldCheck, Zap, type LucideIcon } from 'lucide-react-native';
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { LogoTile } from '@/components/ui/BrandLogo';
import { PressableScale } from '@/components/ui/PressableScale';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import type { Service } from '@/services/api';

/** The cheapest "from" price the server reports across services, shown exactly as written. */
function cheapestFrom(services: Service[]): string | null {
  let best: { value: number; label: string } | null = null;
  for (const service of services) {
    if (!service.price_from) continue;
    const value = Number.parseFloat(service.price_from.replace(/[^\d.]/g, ''));
    if (Number.isFinite(value) && (!best || value < best.value)) best = { value, label: service.price_from };
  }
  return best?.label ?? null;
}

type TrustItem = { icon: LucideIcon; title: string; text: string };

/**
 * Three promises in one row. Trust copy must stay literally true: the server deletes files when an
 * order is delivered (commerce.purge_delivered_files), the SLA is 24 hours, and the price is the
 * live cheapest rate from the server.
 */
export function TrustStrip({ services }: { services: Service[] }) {
  const from = cheapestFrom(services);
  const items: TrustItem[] = [
    { icon: ShieldCheck, title: 'Safe & secure', text: 'Files deleted after delivery' },
    { icon: Zap, title: 'Fast delivery', text: 'At your door within 24 hours' },
    { icon: BadgeIndianRupee, title: 'Low prices', text: from ? `Prints starting at ${from}` : 'Full bill before you pay' },
  ];
  return (
    <View style={styles.strip} accessibilityRole="summary">
      {items.map(({ icon: Icon, title, text }, i) => (
        <Fragment key={title}>
          {i > 0 ? <LinearGradient colors={[Palette.surface, Palette.border, Palette.surface]} style={styles.divider} /> : null}
          <Animated.View entering={FadeInDown.delay(i * Motion.staggerMs).springify()} style={styles.item}>
            <View style={styles.halo}>
              <LinearGradient colors={[Palette.primaryBright, Palette.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.badge}>
                <Icon size={20} color={Palette.textInverse} strokeWidth={2.4} />
              </LinearGradient>
            </View>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {title}
            </Text>
            <Text style={[styles.text, Typography.tabularNums]}>{text}</Text>
          </Animated.View>
        </Fragment>
      ))}
    </View>
  );
}

/** Big, quiet sign-off at the very end of home, then the brand and a way to reach us. */
export function Signoff() {
  return (
    <View style={styles.signoff}>
      <Text style={styles.jumbo} numberOfLines={1} adjustsFontSizeToFit>
        Print it tonight.
      </Text>
      <View style={styles.jumboRow}>
        <Text style={[styles.jumbo, styles.shrink]} numberOfLines={1} adjustsFontSizeToFit>
          Have it tomorrow
        </Text>
        <Heart size={30} color={Palette.accentRose} fill={Palette.accentRose} strokeWidth={0} />
      </View>
      <View style={styles.rule} />
      <View style={styles.brandRow}>
        <LogoTile size={28} tone="brand" faded />
        <Text style={styles.brand}>EzPrint</Text>
      </View>
      <PressableScale accessibilityRole="link" onPress={() => router.push('/help')} style={styles.help} scaleTo={0.97}>
        <Text style={styles.helpText}>Questions? Talk to us</Text>
        <ChevronRight size={16} color={Palette.primaryBright} strokeWidth={2.6} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    backgroundColor: Palette.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Palette.border,
    paddingVertical: Space.xxl,
    paddingHorizontal: Space.xs,
  },
  divider: { width: 1, alignSelf: 'stretch' },
  item: { flex: 1, alignItems: 'center', paddingHorizontal: Space.xs, gap: Space.xs },
  halo: {
    width: 56,
    height: 56,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.xs,
  },
  badge: { width: 38, height: 38, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  title: { ...Typography.cardTitle, color: Palette.textPrimary, textAlign: 'center' },
  text: { ...Typography.caption, fontFamily: Fonts.regular, color: Palette.textMuted, textAlign: 'center' },

  signoff: { paddingHorizontal: Layout.screenPadding + Space.xs, paddingTop: Space.lg, gap: Space.xxs },
  jumbo: { ...Typography.jumbo, color: Palette.watermark },
  jumboRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  shrink: { flexShrink: 1 },
  rule: { height: 1, backgroundColor: Palette.border, marginTop: Space.xxl, marginBottom: Space.lg },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  brand: { ...Typography.title, color: Palette.watermark },
  help: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Space.xxs, minHeight: Layout.minTouchTarget, marginTop: Space.xs },
  helpText: { ...Typography.label, fontFamily: Fonts.bold, color: Palette.primaryBright },
});
