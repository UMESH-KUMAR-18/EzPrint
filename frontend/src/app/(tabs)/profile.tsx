import { router, useFocusEffect } from 'expo-router';
import {
  ChevronRight,
  CircleHelp,
  FileLock2,
  KeyRound,
  LogIn,
  LogOut,
  MapPinHouse,
  Pencil,
  Phone,
  ReceiptText,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { ChipList, EmptyState } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { ThemeSelector } from '@/components/ui/ThemeSelector';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { initials } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { api } from '@/services/api';

function Row({ icon: Icon, title, subtitle, onPress, danger, index }: { icon: LucideIcon; title: string; subtitle?: string; onPress: () => void; danger?: boolean; index: number }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <Animated.View entering={FadeInDown.delay(120 + index * Motion.staggerMs).springify()}>
      <PressableScale onPress={onPress} style={styles.row} scaleTo={0.98} accessibilityLabel={title}>
        <View style={[styles.rowIcon, danger && { backgroundColor: Palette.errorSoft }]}>
          <Icon size={20} color={danger ? Palette.error : Palette.primaryBright} />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.rowTitle, danger && { color: Palette.error }]}>{title}</Text>
          {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
        </View>
        {!danger ? <ChevronRight size={18} color={Palette.textMuted} /> : null}
      </PressableScale>
    </Animated.View>
  );
}

export default function ProfileScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { user, status, signOut, setUser } = useAuth();
  const toast = useToast();
  const [addressCount, setAddressCount] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'authed') return;
      api.me().then(setUser).catch(() => undefined);
      api.addresses().then((a) => setAddressCount(a.length)).catch(() => undefined);
    }, [status, setUser])
  );

  if (status !== 'authed' || !user) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <EmptyState
          icon={LogIn}
          title="You’re browsing as a guest"
          text="Sign in to save addresses, track orders and check out in seconds."
          actionLabel="Sign in or create account"
          onAction={() => router.push({ pathname: '/auth', params: { next: 'back' } })}
          style={styles.guest}
        />
        <View style={styles.guestTheme}>
          <ThemeSelector />
        </View>
      </SafeAreaView>
    );
  }

  const openEdit = () => {
    setName(user.full_name ?? '');
    setPhone(user.phone ?? '');
    setErrors({});
    setEditOpen(true);
  };

  async function saveProfile() {
    const next: typeof errors = {};
    if (name.trim().length < 1) next.name = 'Enter your name.';
    if (phone && !/^\+?[0-9]{10,13}$/.test(phone)) next.phone = 'Enter a 10-digit mobile number.';
    setErrors(next);
    if (Object.keys(next).length) {
      haptic.error();
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateMe({ full_name: name.trim(), ...(phone ? { phone } : {}) });
      setUser(updated);
      haptic.success();
      toast.show('Profile updated');
      setEditOpen(false);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not save profile', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInDown.springify()} style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(user.full_name, user.email)}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>
                {user.full_name || 'Add your name'}
              </Text>
              <Text style={styles.info} numberOfLines={1}>
                {user.email}
              </Text>
            </View>
            <PressableScale accessibilityLabel="Edit profile" onPress={openEdit} style={styles.editBtn} hitSlop={Space.xs}>
              <Pencil size={14} color={Palette.primaryInk} strokeWidth={2.6} />
              <Text style={styles.editText}>Edit</Text>
            </PressableScale>
          </View>
          <View style={styles.heroDivider} />
          {user.phone ? (
            <View style={styles.infoRow}>
              <Phone size={16} color={Palette.textMuted} strokeWidth={2.2} />
              <Text style={[styles.info, Typography.tabularNums]}>{user.phone}</Text>
            </View>
          ) : (
            <PressableScale onPress={openEdit} scaleTo={0.99} style={styles.infoRow} accessibilityLabel="Add a mobile number">
              <Phone size={16} color={Palette.primaryBright} strokeWidth={2.2} />
              <Text style={[styles.info, styles.infoAction]}>Add a mobile number</Text>
            </PressableScale>
          )}
          <ChipList labels={[...(user.has_google ? ['Google linked'] : []), ...(user.has_password ? ['Email & password'] : [])]} />
        </Animated.View>

        <View style={styles.group}>
          <Row index={0} icon={MapPinHouse} title="Saved addresses" subtitle={addressCount === null ? 'Manage where we deliver' : `${addressCount} saved`} onPress={() => router.push('/addresses')} />
          <Row index={1} icon={ReceiptText} title="Order history" subtitle="Track and reorder" onPress={() => router.navigate('/history')} />
        </View>
        <View style={styles.group}>
          <Row
            index={2}
            icon={KeyRound}
            title={user.has_password ? 'Change password' : 'Set a password'}
            subtitle={user.has_password ? 'Confirmed with a code sent to your email' : 'Log in with email too, not just Google'}
            onPress={() => router.push('/change-password')}
          />
          <Row index={3} icon={ShieldCheck} title="Privacy" subtitle="How we handle your files and payments" onPress={() => setPrivacyOpen(true)} />
        </View>
        <Animated.View entering={FadeInDown.delay(120 + 4 * Motion.staggerMs).springify()}>
          <ThemeSelector />
        </Animated.View>
        <View style={styles.group}>
          <Row index={4} icon={CircleHelp} title="Help & support" subtitle="FAQs, WhatsApp and email" onPress={() => router.push('/help')} />
        </View>
        <View style={styles.group}>
          <Row index={5} icon={LogOut} title="Sign out" danger onPress={() => setConfirmOut(true)} />
        </View>
        <Text style={styles.version}>EzPrint · v1.0.0</Text>
      </ScrollView>

      <BottomSheet visible={editOpen} onClose={() => setEditOpen(false)} title="Edit profile" footer={<Button label="Save" onPress={() => void saveProfile()} loading={saving} variant="brand" />}>
        <TextField label="Full name" value={name} onChangeText={setName} error={errors.name} autoComplete="name" />
        <TextField label="Mobile number" value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d+]/g, ''))} error={errors.phone} keyboardType="phone-pad" maxLength={13} style={Typography.tabularNums} />
        <TextField label="Email" value={user.email} editable={false} hint="Email is your login and can’t be changed." />
      </BottomSheet>

      {/* Every line here describes how the app and server behave today (see Help → FAQs). */}
      <BottomSheet visible={privacyOpen} onClose={() => setPrivacyOpen(false)} title="Your privacy" subtitle="What happens to your files and payments." scrollable={false}>
        {[
          { icon: FileLock2, title: 'Private files', text: 'Your files are stored privately. Only you and our print team can open them.' },
          { icon: Trash2, title: 'Deleted after delivery', text: 'We delete your files as soon as your order is delivered.' },
          { icon: ShieldCheck, title: 'Your UPI PIN stays with you', text: 'You pay in your own UPI app. We never see your UPI PIN.' },
        ].map(({ icon: Icon, title, text }) => (
          <View key={title} style={styles.privacyRow}>
            <View style={styles.rowIcon}>
              <Icon size={20} color={Palette.primaryBright} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{title}</Text>
              <Text style={styles.rowSub}>{text}</Text>
            </View>
          </View>
        ))}
      </BottomSheet>

      <BottomSheet visible={confirmOut} onClose={() => setConfirmOut(false)} title="Sign out?" subtitle="You can sign back in anytime." scrollable={false}>
        <View style={styles.confirmRow}>
          <Button label="Stay" variant="secondary" onPress={() => setConfirmOut(false)} style={styles.flex} />
          <Button
            label="Sign out"
            variant="danger"
            style={styles.flex}
            onPress={async () => {
              setConfirmOut(false);
              await signOut();
              router.replace('/auth');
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
  guest: { flex: 1, justifyContent: 'center' },
  guestTheme: { paddingHorizontal: Layout.screenPadding, paddingBottom: Layout.tabBarHeight + Space.section + Space.xl },
  content: { padding: Layout.screenPadding, paddingBottom: Layout.tabBarHeight + Space.section + Space.xl, gap: Space.lg },
  hero: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Space.lg, gap: Space.sm, ...Elevation.card },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  avatar: { width: 56, height: 56, borderRadius: Radii.pill, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...Typography.title, color: Palette.primaryInk },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Palette.primarySoft, paddingHorizontal: Space.md, minHeight: 36, borderRadius: Radii.pill },
  editText: { ...Typography.label, color: Palette.primaryInk, fontFamily: Fonts.bold },
  name: { ...Typography.title, color: Palette.textPrimary },
  heroDivider: { height: 1, backgroundColor: Palette.border, marginVertical: Space.xs },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: Space.xxl },
  info: { ...Typography.body, color: Palette.textSecondary, flexShrink: 1 },
  infoAction: { color: Palette.primaryBright, fontFamily: Fonts.bold },
  group: { backgroundColor: Palette.surface, borderRadius: Radii.lg, overflow: 'hidden', ...Elevation.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.lg, minHeight: Layout.minTouchTarget + Space.lg },
  rowIcon: { width: 40, height: 40, borderRadius: Radii.md, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  rowSub: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium, marginTop: Space.xxs },
  version: { ...Typography.caption, color: Palette.textMuted, textAlign: 'center' },
  confirmRow: { flexDirection: 'row', gap: Space.md },
  privacyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
}));
