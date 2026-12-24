/**
 * Help & support: FAQs that describe exactly how the app works today, plus the shop's real
 * support contacts (SUPPORT_EMAIL / SUPPORT_PHONE on the backend). Contacts are hidden until set,
 * so the app never shows an address nobody reads.
 */
import { useLocalSearchParams } from 'expo-router';
import { ChevronDown, Mail, MessageCircle, Phone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, ScreenHeader } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useToast } from '@/context/ToastContext';
import { api, type AppConfig } from '@/services/api';

function faqs(maxMb: number) {
  return [
    {
      q: 'When will my order arrive?',
      a: 'Within 24 hours of your payment being confirmed, as long as your pin code is live. The order page shows a live countdown.',
    },
    {
      q: 'What can I order?',
      a: 'B&W and colour documents, project & thesis binding, photo prints, ID & passport photos, polaroids, and laminated certificates or ID cards.',
    },
    {
      q: 'Which files can I upload?',
      a: `PDFs for documents and binding, JPG, PNG or HEIC for photo services, and either for Print & Laminate. Up to ${maxMb} MB per file.`,
    },
    {
      q: 'Can I print only some pages in colour?',
      a: 'Yes. Choose “Mixed” under Print colour, set how many pages need colour, and tell us which ones in the instructions box.',
    },
    {
      q: 'How is the price worked out?',
      a: 'Every service shows its rates up front, and the price updates live as you change options. You see the full bill, including delivery, before you pay.',
    },
    {
      q: 'How do I pay?',
      a: 'With any UPI app, like GPay, PhonePe or Paytm. We start printing as soon as your payment is confirmed.',
    },
    {
      q: 'Can I cancel an order?',
      a: 'Unpaid orders can be cancelled from the order page. For an order you’ve already paid for, contact us below.',
    },
    {
      q: 'How do I order the same thing again?',
      a: 'Open a past order and tap “Order again”. We keep the same options, priced at today’s rates. Files are deleted after delivery, so you’ll upload yours again.',
    },
    {
      q: 'Are my files private?',
      a: 'Yes. Your files are stored privately, only you and our print team can open them, and they’re deleted as soon as your order is delivered.',
    },
  ];
}

function Faq({ q, a, index }: { q: string; a: string; index: number }) {
  const [open, setOpen] = useState(false);
  const chevron = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(open ? '180deg' : '0deg', { duration: Motion.fastTransitionMs }) }],
  }));
  return (
    <Animated.View entering={FadeInDown.delay(index * (Motion.staggerMs / 2)).springify()}>
      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        scaleTo={0.99}
        style={styles.faq}>
        <View style={styles.faqHead}>
          <Text style={styles.faqQ}>{q}</Text>
          <Animated.View style={chevron}>
            <ChevronDown size={18} color={Palette.textMuted} strokeWidth={2.4} />
          </Animated.View>
        </View>
        {open ? (
          <Animated.Text entering={FadeIn.duration(Motion.fastTransitionMs)} style={styles.faqA}>
            {a}
          </Animated.Text>
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

function ContactButton({ icon: Icon, label, onPress }: { icon: typeof Mail; label: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} style={styles.contactBtn}>
      <View style={styles.contactIcon}>
        <Icon size={20} color={Palette.primary} strokeWidth={2.2} />
      </View>
      <Text style={styles.contactLabel}>{label}</Text>
    </PressableScale>
  );
}

export default function HelpScreen() {
  const { order } = useLocalSearchParams<{ order?: string }>();
  const toast = useToast();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api
      .appConfig()
      .then(setConfig)
      .catch(() => setConfig(null))
      .finally(() => setLoaded(true));
  }, []);

  const message = order ? `Hi, I need help with my EzPrint order #${order}.` : 'Hi, I need help with EzPrint.';
  const phone = config?.support_phone?.replace(/[^\d]/g, '') ?? '';

  async function open(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      toast.show('Couldn’t open that app on this phone', 'error');
    }
  }

  const hasContact = Boolean(config?.support_email || phone);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Help & support" subtitle={order ? `About order #${order}` : 'Answers to common questions'} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!loaded ? (
          <Skeleton height={112} radius={Radii.lg} />
        ) : hasContact ? (
          <Animated.View entering={FadeInDown.springify()}>
            <Card style={styles.contactCard}>
              <Text style={styles.cardTitle}>Talk to us</Text>
              {config?.support_hours ? <Text style={styles.muted}>{config.support_hours}</Text> : null}
              <View style={styles.contactRow}>
                {phone ? (
                  <ContactButton icon={MessageCircle} label="WhatsApp" onPress={() => void open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`)} />
                ) : null}
                {phone ? <ContactButton icon={Phone} label="Call" onPress={() => void open(`tel:+${phone}`)} /> : null}
                {config?.support_email ? (
                  <ContactButton
                    icon={Mail}
                    label="Email"
                    onPress={() => void open(`mailto:${config.support_email}?subject=${encodeURIComponent(order ? `Order #${order}` : 'EzPrint help')}&body=${encodeURIComponent(message)}`)}
                  />
                ) : null}
              </View>
            </Card>
          </Animated.View>
        ) : null}

        <Text style={styles.section}>Frequently asked</Text>
        <View style={styles.faqList}>
          {faqs(config?.max_upload_mb ?? 50).map((item, i) => (
            <Faq key={item.q} q={item.q} a={item.a} index={i} />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  content: { padding: Layout.screenPadding, gap: Space.md, paddingBottom: Space.section },
  contactCard: { gap: Space.sm },
  cardTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  muted: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  contactRow: { flexDirection: 'row', gap: Space.sm, marginTop: Space.xs },
  contactBtn: {
    flex: 1,
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.border,
    minHeight: Layout.minTouchTarget,
  },
  contactIcon: { width: 40, height: 40, borderRadius: Radii.pill, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  contactLabel: { ...Typography.label, color: Palette.textPrimary },
  section: { ...Typography.sectionTitle, color: Palette.textPrimary, marginTop: Space.sm },
  faqList: { gap: Space.sm },
  faq: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md + 2,
    gap: Space.sm,
    minHeight: Layout.minTouchTarget,
  },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  faqQ: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },
  faqA: { ...Typography.body, color: Palette.textSecondary },
});
