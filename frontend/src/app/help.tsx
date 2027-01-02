/**
 * Help & support: FAQs that describe exactly how the app works today, plus the shop's real
 * support contacts (SUPPORT_PHONE for WhatsApp / SUPPORT_EMAIL on the backend). Contacts are hidden
 * until set, so the app never shows an address nobody reads.
 */
import { useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronRight, Mail, MessageCircle } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, ScreenHeader } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { api, type AppConfig } from '@/services/api';

function faqs(maxMb: number, word: boolean) {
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
      q: 'Can I order from several services at once?',
      a: 'Yes. Add each one to your cart, then place a single order. You pay once, and delivery is charged once for everything.',
    },
    {
      q: 'Which files can I upload?',
      a: `${word ? 'PDF or Word files' : 'PDFs'} for documents and binding, JPG, PNG or HEIC for photo services, and either for Print & Laminate. Up to ${maxMb} MB per file. Tap a file after uploading to check every page.`,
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
  const { Palette } = useTheme();
  const styles = useStyles();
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

function ContactRow({ icon: Icon, title, text, onPress }: { icon: typeof Mail; title: string; text: string; onPress: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`${title}. ${text}`} onPress={onPress} style={styles.contactRow} scaleTo={0.98}>
      <View style={styles.contactIcon}>
        <Icon size={20} color={Palette.primaryInk} strokeWidth={2.2} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.contactTitle}>{title}</Text>
        <Text style={styles.muted} numberOfLines={1}>
          {text}
        </Text>
      </View>
      <ChevronRight size={18} color={Palette.textMuted} strokeWidth={2.4} />
    </PressableScale>
  );
}

export default function HelpScreen() {
  const styles = useStyles();
  const { order } = useLocalSearchParams<{ order?: string }>();
  const toast = useToast();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [noWhatsApp, setNoWhatsApp] = useState(false);

  useEffect(() => {
    api
      .appConfig()
      .then(setConfig)
      .catch(() => setConfig(null))
      .finally(() => setLoaded(true));
  }, []);

  const message = order ? `Hi, I need help with my EzPrint order #${order}.` : 'Hi, I need help with EzPrint.';
  const phone = config?.support_phone?.replace(/[^\d]/g, '') ?? '';
  const email = config?.support_email ?? '';
  const text = encodeURIComponent(message);

  /** Opens WhatsApp itself; a phone without it gets the other ways to reach us. */
  async function openWhatsApp() {
    try {
      if (Platform.OS === 'web') await Linking.openURL(`https://wa.me/${phone}?text=${text}`);
      else await Linking.openURL(`whatsapp://send?phone=${phone}&text=${text}`);
    } catch {
      setNoWhatsApp(true);
    }
  }

  async function openWhatsAppWeb() {
    setNoWhatsApp(false);
    try {
      await Linking.openURL(`https://wa.me/${phone}?text=${text}`);
    } catch {
      toast.show('Couldn’t open your browser', 'error');
    }
  }

  async function openEmail() {
    setNoWhatsApp(false);
    const subject = order ? `EzPrint Customer Support: order #${order}` : 'EzPrint Customer Support';
    try {
      await Linking.openURL(`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${text}`);
    } catch {
      toast.show(`No email app found. Write to us at ${email}`, 'error');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Help & support" subtitle={order ? `About order #${order}` : 'Answers to common questions'} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!loaded ? (
          <Skeleton height={112} radius={Radii.lg} />
        ) : phone || email ? (
          <Animated.View entering={FadeInDown.springify()}>
            <Card style={styles.contactCard}>
              <View>
                <Text style={styles.cardTitle}>Talk to us</Text>
                {config?.support_hours ? <Text style={styles.muted}>{config.support_hours}</Text> : null}
              </View>
              {phone ? <ContactRow icon={MessageCircle} title="WhatsApp support" text="Chat with our team" onPress={() => void openWhatsApp()} /> : null}
              {email ? <ContactRow icon={Mail} title="Email support" text={email} onPress={() => void openEmail()} /> : null}
            </Card>
          </Animated.View>
        ) : (
          <Card style={styles.contactCard}>
            <Text style={styles.cardTitle}>Support contacts aren’t available right now</Text>
            <Text style={styles.muted}>
              {__DEV__ && config ? 'Set SUPPORT_PHONE (WhatsApp) and SUPPORT_EMAIL in the backend .env to show them here.' : 'Please check back soon. The answers below may help in the meantime.'}
            </Text>
          </Card>
        )}

        <Text style={styles.section}>Frequently asked</Text>
        <View style={styles.faqList}>
          {faqs(config?.max_upload_mb ?? 50, Boolean(config?.accepts_word)).map((item, i) => (
            <Faq key={item.q} q={item.q} a={item.a} index={i} />
          ))}
        </View>
      </ScrollView>

      <BottomSheet
        visible={noWhatsApp}
        onClose={() => setNoWhatsApp(false)}
        title="WhatsApp isn’t installed"
        subtitle={email ? 'Email us instead, or open the chat in your browser.' : 'You can open the chat in your browser instead.'}
        scrollable={false}>
        {email ? <Button label="Email us" variant="brand" onPress={() => void openEmail()} /> : null}
        <Button label="Open in browser" variant={email ? 'secondary' : 'brand'} onPress={() => void openWhatsAppWeb()} />
      </BottomSheet>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  content: { padding: Layout.screenPadding, gap: Space.md, paddingBottom: Space.section },
  contactCard: { gap: Space.md },
  cardTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  muted: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  flex: { flex: 1 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.border,
    minHeight: Layout.minTouchTarget,
  },
  contactIcon: { width: 40, height: 40, borderRadius: Radii.pill, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  contactTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  section: { ...Typography.sectionTitle, color: Palette.textPrimary, marginTop: Space.sm },
  faqList: { gap: Space.sm },
  faq: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    ...Elevation.card,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md + 2,
    gap: Space.sm,
    minHeight: Layout.minTouchTarget,
  },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  faqQ: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },
  faqA: { ...Typography.body, color: Palette.textSecondary },
}));
