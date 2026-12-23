/**
 * Signed-in password change, confirmed by an email code.
 *
 *   form (current + new + confirm) ──► code (6 digits from email) ──► done
 *
 * Accounts without a password (Google sign-in only) skip "current password" and set their first one.
 * "Forgot current password?" switches to the reset flow: same screens, no current password needed,
 * because the emailed code already proves the account is theirs.
 */
import { router } from 'expo-router';
import { Check, Mail, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { OtpInput } from '@/components/auth/OtpInput';
import { PasswordMeter } from '@/components/auth/PasswordMeter';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/Common';
import { TextField } from '@/components/ui/TextField';
import { Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { haptic } from '@/lib/haptics';
import { api } from '@/services/api';
import { requestPasswordReset, resetPassword, type AuthTokens } from '@/services/auth';

type Step = 'form' | 'code' | 'done';
type Mode = 'change' | 'reset';

export default function ChangePasswordScreen() {
  const { user, status, signIn } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const hasPassword = Boolean(user?.has_password);

  const [step, setStep] = useState<Step>('form');
  const [mode, setMode] = useState<Mode>('change');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ current?: string; password?: string; confirm?: string }>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const newRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const needsCurrent = hasPassword && mode === 'change';
  const setting = !hasPassword;
  const title = setting ? 'Set a password' : 'Change password';

  useEffect(() => {
    if (status === 'guest') router.replace({ pathname: '/auth', params: { next: 'back' } });
  }, [status]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Android back on the code step returns to the form instead of leaving.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step !== 'code') return false;
      setCode('');
      setError('');
      setStep('form');
      return true;
    });
    return () => sub.remove();
  }, [step]);

  if (!user) return <SafeAreaView style={styles.safe} />;

  function backToForm() {
    setCode('');
    setError('');
    setStep('form');
  }

  async function run(task: () => Promise<void>, fallback: string) {
    setError('');
    setLoading(true);
    try {
      await task();
    } catch (e) {
      const message = e instanceof Error ? e.message : fallback;
      if (/current password/i.test(message)) {
        setErrors({ current: message });
        backToForm();
      } else {
        setError(message);
      }
      haptic.error();
    } finally {
      setLoading(false);
    }
  }

  function sendCode() {
    const next: typeof errors = {};
    if (needsCurrent && !current) next.current = 'Enter your current password.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    else if (needsCurrent && password === current) next.password = 'Pick a password that’s different from your current one.';
    else if (password !== confirm) next.confirm = 'Passwords don’t match.';
    setErrors(next);
    if (Object.keys(next).length) {
      haptic.error();
      return;
    }
    void run(async () => {
      if (mode === 'reset') await requestPasswordReset(user!.email);
      else await api.passwordChangeCode(needsCurrent ? current : undefined);
      setCode('');
      setCooldown(Motion.resendCooldownSeconds);
      haptic.success();
      setStep('code');
    }, 'We couldn’t send the code. Try again.');
  }

  function resend() {
    if (cooldown > 0) return;
    void run(async () => {
      if (mode === 'reset') await requestPasswordReset(user!.email);
      else await api.passwordChangeCode(needsCurrent ? current : undefined);
      setCooldown(Motion.resendCooldownSeconds);
      toast.show('A new code is on its way');
    }, 'Couldn’t resend the code.');
  }

  function confirmCode(value = code) {
    if (!/^\d{6}$/.test(value)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    void run(async () => {
      let tokens: AuthTokens;
      try {
        tokens =
          mode === 'reset'
            ? await resetPassword(user!.email, value, password)
            : await api.changePassword({ ...(needsCurrent ? { current_password: current } : {}), new_password: password, code: value });
      } catch (e) {
        setCode('');
        throw e;
      }
      await signIn(tokens);
      haptic.success();
      setStep('done');
    }, 'That code didn’t work.');
  }

  function renderForm() {
    return (
      <Animated.View key="form" entering={FadeIn.duration(Motion.fastTransitionMs)} style={styles.body}>
        <View style={styles.note}>
          <View style={styles.noteIcon}>
            <ShieldCheck size={18} color={Palette.primaryBright} strokeWidth={2.4} />
          </View>
          <Text style={styles.noteText}>
            {mode === 'reset'
              ? 'No problem. We’ll email a code to '
              : 'For your safety, we’ll email a 6-digit code to '}
            <Text style={styles.strong}>{user!.email}</Text>
            {mode === 'reset' ? ' instead of asking for your current password.' : ' before saving the new password.'}
          </Text>
        </View>

        {needsCurrent ? (
          <View>
            <TextField
              label="Current password"
              password
              value={current}
              onChangeText={(t) => {
                setCurrent(t);
                if (errors.current) setErrors((e) => ({ ...e, current: undefined }));
              }}
              error={errors.current}
              autoComplete="current-password"
              textContentType="password"
              placeholder="Your current password"
              returnKeyType="next"
              onSubmitEditing={() => newRef.current?.focus()}
              submitBehavior="submit"
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMode('reset');
                setCurrent('');
                setErrors({});
                setError('');
              }}
              hitSlop={Space.sm}
              style={styles.forgot}>
              <Text style={styles.link}>Forgot current password?</Text>
            </Pressable>
          </View>
        ) : null}

        <TextField
          ref={newRef}
          label={setting ? 'Password' : 'New password'}
          password
          value={password}
          onChangeText={(t) => {
            setPassword(t);
            if (errors.password) setErrors((e) => ({ ...e, password: undefined }));
          }}
          error={errors.password}
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder="At least 8 characters"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
          submitBehavior="submit"
        />
        <PasswordMeter password={password} />
        <TextField
          ref={confirmRef}
          label={setting ? 'Confirm password' : 'Confirm new password'}
          password
          value={confirm}
          onChangeText={(t) => {
            setConfirm(t);
            if (errors.confirm) setErrors((e) => ({ ...e, confirm: undefined }));
          }}
          error={errors.confirm}
          hint={confirm && confirm === password ? 'Passwords match' : null}
          autoComplete="new-password"
          textContentType="newPassword"
          placeholder="Type it again"
          returnKeyType="go"
          onSubmitEditing={sendCode}
        />
        <ErrorNote message={error} />
        <Button variant="brand" label="Send code to my email" loading={loading} onPress={sendCode} />
        {mode === 'reset' && hasPassword ? (
          <Pressable accessibilityRole="button" onPress={() => setMode('change')} hitSlop={Space.sm} style={styles.center}>
            <Text style={styles.muted}>
              Remembered it? <Text style={styles.link}>Use current password</Text>
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    );
  }

  function renderCode() {
    return (
      <Animated.View key="code" entering={FadeInRight.duration(260)} style={styles.body}>
        <View style={styles.codeHead}>
          <View style={styles.mailBadge}>
            <Mail size={26} color={Palette.primaryBright} strokeWidth={2.2} />
          </View>
          <Text style={styles.title}>Check your email</Text>
          <Text style={[styles.muted, styles.textCenter]}>
            Enter the 6-digit code we sent to <Text style={styles.strong}>{user!.email}</Text>
          </Text>
        </View>
        <OtpInput
          value={code}
          error={Boolean(error)}
          onChange={(v) => {
            setCode(v);
            if (error) setError('');
            if (v.length === 6) confirmCode(v);
          }}
        />
        <ErrorNote message={error} />
        <Button variant="brand" label={setting ? 'Set password' : 'Change password'} loading={loading} disabled={code.length !== 6} onPress={() => confirmCode()} />
        <View style={styles.center}>
          <Pressable accessibilityRole="button" disabled={cooldown > 0 || loading} onPress={resend} hitSlop={Space.sm}>
            <Text style={styles.muted}>
              Didn’t get it?{' '}
              <Text style={[styles.link, cooldown > 0 && styles.linkDisabled, Typography.tabularNums]}>
                {cooldown > 0 ? `Resend in 0:${String(cooldown).padStart(2, '0')}` : 'Resend code'}
              </Text>
            </Text>
          </Pressable>
          <Text style={styles.fine}>Code expires in 10 minutes. Check spam if it’s not in your inbox.</Text>
        </View>
      </Animated.View>
    );
  }

  function renderDone() {
    return (
      <View style={[styles.body, styles.done]}>
        <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.doneBadge}>
          <Check size={40} color={Palette.textInverse} strokeWidth={3} />
        </Animated.View>
        <Text style={styles.title}>{setting ? 'Password set' : 'Password changed'}</Text>
        <Text style={[styles.muted, styles.textCenter]}>
          {setting ? 'You can now log in with your email and this password, or keep using Google.' : 'Use your new password next time you log in.'} Other devices were signed out; you’re still logged in here.
        </Text>
        <Button variant="brand" label="Done" onPress={() => router.back()} style={styles.doneBtn} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title={step === 'done' ? title : mode === 'reset' ? 'Reset password' : title}
        subtitle={step === 'code' ? 'Step 2 of 2 · Confirm it’s you' : step === 'form' ? 'Step 1 of 2' : undefined}
        onBack={step === 'code' ? backToForm : undefined}
      />
      <KeyboardAwareScrollView
        bottomOffset={Space.xl}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Space.xxxl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {step === 'form' ? renderForm() : step === 'code' ? renderCode() : renderDone()}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return (
    <Animated.View entering={FadeIn.duration(Motion.fastTransitionMs)} style={styles.errorBox} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.errorText}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Palette.canvas },
  content: { padding: Layout.screenPadding, width: '100%', maxWidth: 520, alignSelf: 'center' },
  body: { gap: Space.lg, backgroundColor: Palette.surface, borderRadius: Radii.lg, borderWidth: 1, borderColor: Palette.border, padding: Space.xl },
  note: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start', backgroundColor: Palette.primarySoft, borderRadius: Radii.md, padding: Space.md },
  noteIcon: { width: 32, height: 32, borderRadius: Radii.pill, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' },
  noteText: { ...Typography.label, fontFamily: Fonts.medium, color: Palette.textSecondary, flex: 1 },
  strong: { fontFamily: Fonts.bold, color: Palette.textPrimary },
  forgot: { alignSelf: 'flex-end', minHeight: Layout.minTouchTarget - Space.sm, justifyContent: 'center', marginTop: Space.xxs },
  link: { fontFamily: Fonts.bold, color: Palette.primaryBright },
  linkDisabled: { color: Palette.textMuted },
  muted: { ...Typography.body, color: Palette.textMuted },
  fine: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center' },
  center: { alignItems: 'center', gap: Space.sm, minHeight: Layout.minTouchTarget, justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  codeHead: { alignItems: 'center', gap: Space.sm },
  mailBadge: { width: 60, height: 60, borderRadius: Radii.pill, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: Space.xs },
  title: { ...Typography.heroTitle, fontSize: 22, color: Palette.textPrimary, textAlign: 'center' },
  errorBox: { backgroundColor: Palette.errorSoft, paddingVertical: Space.sm + 2, paddingHorizontal: Space.md, borderRadius: Radii.sm },
  errorText: { ...Typography.label, color: Palette.error },
  done: { alignItems: 'center', paddingVertical: Space.xxxl },
  doneBadge: { width: 84, height: 84, borderRadius: Radii.pill, backgroundColor: Palette.slaSuccess, alignItems: 'center', justifyContent: 'center', marginBottom: Space.sm },
  doneBtn: { alignSelf: 'stretch', marginTop: Space.md },
});
