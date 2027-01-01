/**
 * Identifier-first sign in / sign up (the Swiggy · Blinkit pattern): one email field decides the
 * next step, so there is no "Log in vs Sign up" choice to make and no long form to scroll.
 *
 *   email ──► password            (existing account with a password)
 *         ──► google              (existing Google-only account)
 *         ──► create ──► otp ──► success   (new account: password + confirm, then email OTP)
 *   password / google ──► resetCode ──► resetPassword ──► success   (forgot password, email OTP)
 *
 * Layout rule: every step fits one screen. The brand hero is flexible: when the keyboard opens or a
 * step needs more room it steps down (full → headline → logo → hidden) instead of the page scrolling.
 * A scroll fallback exists only for very small phones with the keyboard open.
 */
import * as Google from 'expo-auth-session/providers/google';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { ArrowLeft, Check, Clock3, IndianRupee, Lock, Mail, ShieldCheck } from 'lucide-react-native';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type TextInputInstance,
} from 'react-native';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  LinearTransition,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { OtpInput } from '@/components/auth/OtpInput';
import { PasswordMeter } from '@/components/auth/PasswordMeter';
import { LogoTile } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/Common';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { Fonts, Layout, LightPalette, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { haptic } from '@/lib/haptics';
import {
  checkEmailStatus,
  googleAndroidClientId,
  googleIosClientId,
  googlePlatformClientId,
  googleWebClientId,
  registerWithEmail,
  requestPasswordReset,
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
  verifyEmailCode,
  verifyResetCode,
  type AuthTokens,
} from '@/services/auth';

WebBrowser.maybeCompleteAuthSession();

type Step = 'email' | 'password' | 'google' | 'create' | 'otp' | 'resetCode' | 'resetPassword' | 'success';
type HeroSize = 'full' | 'rich' | 'headline' | 'logo' | 'none';

const PREVIOUS: Partial<Record<Step, Step>> = { password: 'email', google: 'email', create: 'email', otp: 'create', resetPassword: 'resetCode' };
const UNCONFIGURED_GOOGLE_CLIENT_ID = 'unconfigured.apps.googleusercontent.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const googleEnvName =
  Platform.select({ android: 'GOOGLE_ANDROID_CLIENT_ID', ios: 'GOOGLE_IOS_CLIENT_ID', default: 'GOOGLE_WEB_CLIENT_ID' }) ??
  'GOOGLE_WEB_CLIENT_ID';

/** Hero detail level from the height the layout actually gives it. */
function heroSizeFor(height: number): HeroSize {
  if (height >= 390) return 'full'; // copy + trust chips + illustration
  if (height >= 270) return 'rich'; // copy + trust chips
  if (height >= 150) return 'headline';
  if (height >= 64) return 'logo';
  return 'none';
}

/* ----------------------------------------------------------------------------------- pieces */

function GoogleLogo({ size = 20 }: { size?: number }) {
  const { Palette } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill={Palette.googleYellow} d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <Path fill={Palette.googleRed} d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill={Palette.googleGreen} d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill={Palette.googleBlue} d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </Svg>
  );
}

function BrandMark() {
  const styles = useStyles();
  return (
    <View style={styles.brandRow}>
      <LogoTile size={34} />
      <Text style={styles.brand}>EzPrint</Text>
    </View>
  );
}

/** A slow, UI-thread float for the hero illustration. */
function Floating({ delay, style, children }: { delay: number; style: object; children?: React.ReactNode }) {
  const y = useSharedValue(0);
  useEffect(() => {
    const t = setTimeout(() => {
      const ease = Easing.inOut(Easing.quad);
      y.set(withRepeat(withSequence(withTiming(-6, { duration: 1800, easing: ease }), withTiming(0, { duration: 1800, easing: ease })), -1));
    }, delay);
    return () => clearTimeout(t);
  }, [delay, y]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

function HeroArt() {
  const styles = useStyles();
  return (
    <View style={styles.art} pointerEvents="none">
      <Floating delay={0} style={styles.doc}>
        <View style={styles.docHeader} />
        <View style={styles.docLine} />
        <View style={styles.docLine} />
        <View style={[styles.docLine, styles.docLineShort]} />
        <View style={styles.docPhoto} />
      </Floating>
      <Floating delay={600} style={styles.etaChip}>
        <Clock3 size={13} color={LightPalette.primary} strokeWidth={2.6} />
        <Text style={[styles.etaText, Typography.tabularNums]}>24h</Text>
      </Floating>
    </View>
  );
}

const TRUST = [
  { icon: Clock3, label: '24-hr delivery' },
  { icon: ShieldCheck, label: 'Secure UPI' },
  { icon: IndianRupee, label: 'Live pricing' },
] as const;

function Hero({ size }: { size: HeroSize }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  if (size === 'none') return null;
  if (size === 'logo') {
    return (
      <Animated.View entering={FadeIn.duration(Motion.fastTransitionMs)} style={styles.heroLogoOnly}>
        <BrandMark />
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.heroInner}>
      <BrandMark />
      <View style={styles.artSlot}>{size === 'full' ? <HeroArt /> : null}</View>
      <View style={styles.heroCopy}>
        <Text style={styles.heroTitle}>Prints at your door{'\n'}in 24 hours.</Text>
        {size === 'full' || size === 'rich' ? (
          <>
            <Text style={styles.heroSub}>Notes, assignments, photos & more. Order in a minute, pay securely by UPI.</Text>
            {/* All three promises on one line: one glass bar, split by hairlines. */}
            <View style={styles.trustRow}>
              {TRUST.map(({ icon: Icon, label }, i) => (
                <Fragment key={label}>
                  {i > 0 ? <View style={styles.trustDivider} /> : null}
                  <View style={styles.trustChip}>
                    <Icon size={12} color={Palette.textInverse} strokeWidth={2.4} />
                    <Text style={styles.trustText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                      {label}
                    </Text>
                  </View>
                </Fragment>
              ))}
            </View>
          </>
        ) : null}
      </View>
    </Animated.View>
  );
}

function StepHeader({ title, subtitle, onBack, progress }: { title: string; subtitle?: React.ReactNode; onBack?: () => void; progress?: [number, number] }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.stepHeader}>
      {onBack || progress ? (
        <View style={styles.stepTopRow}>
          {onBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} hitSlop={Space.sm} style={styles.backBtn}>
              <ArrowLeft size={20} color={Palette.textPrimary} strokeWidth={2.4} />
            </Pressable>
          ) : (
            <View />
          )}
          {progress ? (
            <View style={styles.progress} accessibilityLabel={`Step ${progress[0]} of ${progress[1]}`}>
              {Array.from({ length: progress[1] }, (_, i) => (
                <View key={i} style={[styles.progressDot, i < progress[0] && styles.progressDotOn]} />
              ))}
              <Text style={[styles.progressText, Typography.tabularNums]}>
                Step {progress[0]} of {progress[1]}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

function EmailChip({ email, onChange }: { email: string; onChange: () => void }) {
  const { Palette } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.emailChip}>
      <Mail size={16} color={Palette.textMuted} />
      <Text style={styles.emailChipText} numberOfLines={1}>
        {email}
      </Text>
      <Pressable accessibilityRole="button" onPress={onChange} hitSlop={Space.md}>
        <Text style={styles.link}>Change</Text>
      </Pressable>
    </View>
  );
}


/* ----------------------------------------------------------------------------------- screen */

export default function AuthScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { signIn } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // The keyboard already covers the navigation bar, so its safe-area padding would be a white strip.
  const keyboardOpen = useKeyboardState((s) => s.isVisible);
  const params = useLocalSearchParams<{ next?: string }>();

  const [step, setStep] = useState<Step>('email');
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [hasGoogle, setHasGoogle] = useState(false);
  const [resetFrom, setResetFrom] = useState<Step>('password');
  const [success, setSuccess] = useState({ title: 'You’re all set!', text: 'Your EzPrint account is ready. Let’s get printing.' });
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [cooldown, setCooldown] = useState(0);
  const [heroHeight, setHeroHeight] = useState(0);
  const [panelOverflows, setPanelOverflows] = useState(false);
  const panelBox = useRef({ view: 0, content: 0 });
  const confirmRef = useRef<TextInputInstance>(null);

  const normalizedEmail = useMemo(() => email.trim().toLowerCase(), [email]);
  const heroSize = heroSizeFor(heroHeight);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: googleWebClientId || UNCONFIGURED_GOOGLE_CLIENT_ID,
    androidClientId: googleAndroidClientId || UNCONFIGURED_GOOGLE_CLIENT_ID,
    iosClientId: googleIosClientId || UNCONFIGURED_GOOGLE_CLIENT_ID,
    scopes: ['openid', 'profile', 'email'],
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const go = useCallback((next: Step, dir: 'forward' | 'back' = 'forward') => {
    setDirection(dir);
    setError('');
    setFieldErrors({});
    setStep(next);
  }, []);

  const goBack = useCallback(() => {
    const prev = step === 'resetCode' ? resetFrom : PREVIOUS[step];
    if (!prev) return false;
    if (prev === 'email') {
      setPassword('');
      setConfirm('');
    }
    go(prev, 'back');
    return true;
  }, [go, resetFrom, step]);

  // Android hardware back walks the steps before it leaves the screen.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);

  const finish = useCallback(
    async (tokens: AuthTokens, celebrate: boolean) => {
      await signIn(tokens);
      haptic.success();
      const leave = () => {
        if (params.next === 'back' && router.canGoBack()) router.back();
        else router.replace('/(tabs)');
      };
      if (celebrate) {
        go('success');
        setTimeout(leave, 1300);
      } else {
        leave();
      }
    },
    [go, params.next, signIn]
  );

  // The Google hook exchanges the auth code for an ID token internally and only exposes the
  // final result via `response`, so syncing UI state from it here is a genuine external-system effect.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (response?.type === 'success') {
      const idToken = response.authentication?.idToken ?? response.params?.id_token;
      if (!idToken) {
        setError("Google didn't return a sign-in token. Please try again.");
        setGoogleLoading(false);
        return;
      }
      setGoogleLoading(true);
      signInWithGoogle(idToken)
        .then((tokens) => finish(tokens, false))
        .catch((e: unknown) => {
          setError(e instanceof Error ? e.message : 'Google sign-in failed.');
          haptic.error();
        })
        .finally(() => setGoogleLoading(false));
    } else if (response) {
      setGoogleLoading(false);
    }
  }, [response, finish]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function google() {
    setError('');
    if (!googlePlatformClientId) {
      toast.show(`Google sign-in needs ${googleEnvName} in the project .env`, 'info');
      return;
    }
    setGoogleLoading(true);
    void promptAsync().catch(() => setGoogleLoading(false));
  }

  async function run(task: () => Promise<void>, fallback: string) {
    setError('');
    setLoading(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : fallback);
      haptic.error();
    } finally {
      setLoading(false);
    }
  }

  function submitEmail() {
    if (!EMAIL_RE.test(normalizedEmail)) {
      setFieldErrors({ email: 'Enter a valid email address, like you@college.edu' });
      haptic.error();
      return;
    }
    void run(async () => {
      const status = await checkEmailStatus(normalizedEmail);
      setHasGoogle(status.has_google);
      if (!status.exists) go('create');
      else if (status.has_password) go('password');
      else go('google');
    }, 'We couldn’t reach EzPrint. Check your connection and try again.');
  }

  function submitPassword() {
    if (!password) {
      setFieldErrors({ password: 'Enter your password.' });
      haptic.error();
      return;
    }
    void run(async () => finish(await signInWithEmail(normalizedEmail, password), false), 'Something went wrong. Try again.');
  }

  function submitCreate() {
    const next: Record<string, string> = {};
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    else if (password !== confirm) next.confirm = 'Passwords don’t match.';
    setFieldErrors(next);
    if (Object.keys(next).length) {
      haptic.error();
      return;
    }
    void run(async () => {
      await registerWithEmail(normalizedEmail, password);
      setCode('');
      setCooldown(Motion.resendCooldownSeconds);
      haptic.success();
      go('otp');
    }, 'We couldn’t send your code. Try again.');
  }

  function verify(value = code) {
    if (!/^\d{6}$/.test(value)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    void run(async () => {
      try {
        await finish(await verifyEmailCode(normalizedEmail, value), true);
      } catch (e) {
        setCode('');
        throw e;
      }
    }, 'That code didn’t work.');
  }

  function resend() {
    if (cooldown > 0) return;
    void run(async () => {
      await registerWithEmail(normalizedEmail, password);
      setCooldown(Motion.resendCooldownSeconds);
      toast.show('A new code is on its way');
    }, 'Couldn’t resend the code.');
  }

  /** Forgot password: email a code to the account, then ask for it. */
  function startReset(from: Step) {
    setResetFrom(from);
    void run(async () => {
      await requestPasswordReset(normalizedEmail);
      setCode('');
      setPassword('');
      setConfirm('');
      setCooldown(Motion.resendCooldownSeconds);
      haptic.success();
      go('resetCode');
    }, 'We couldn’t send the reset code. Try again.');
  }

  function verifyReset(value = code) {
    if (!/^\d{6}$/.test(value)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    void run(async () => {
      try {
        await verifyResetCode(normalizedEmail, value);
      } catch (e) {
        setCode('');
        throw e;
      }
      haptic.success();
      go('resetPassword');
    }, 'That code didn’t work.');
  }

  function resendReset() {
    if (cooldown > 0) return;
    void run(async () => {
      await requestPasswordReset(normalizedEmail);
      setCooldown(Motion.resendCooldownSeconds);
      toast.show('A new code is on its way');
    }, 'Couldn’t resend the code.');
  }

  function submitReset() {
    const next: Record<string, string> = {};
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    else if (password !== confirm) next.confirm = 'Passwords don’t match.';
    setFieldErrors(next);
    if (Object.keys(next).length) {
      haptic.error();
      return;
    }
    void run(async () => {
      const tokens = await resetPassword(normalizedEmail, code, password);
      setSuccess({ title: 'Password updated', text: 'You’re logged in. Other devices were signed out for your safety.' });
      await finish(tokens, true);
    }, 'We couldn’t save your new password. Try again.');
  }

  function measurePanel(kind: 'view' | 'content', size: number) {
    panelBox.current[kind] = size;
    const overflow = panelBox.current.content > panelBox.current.view + 1;
    if (overflow !== panelOverflows) setPanelOverflows(overflow);
  }

  const entering = (direction === 'forward' ? FadeInRight : FadeInLeft).duration(260).easing(Easing.out(Easing.cubic));
  const exiting = FadeOut.duration(120);

  const googleButton = (
    <PressableScale
      accessibilityLabel="Continue with Google"
      disabled={googleLoading || (!request && Boolean(googlePlatformClientId))}
      onPress={google}
      style={styles.googleBtn}>
      <GoogleLogo />
      <Text style={styles.googleText}>{googleLoading ? 'Connecting to Google…' : 'Continue with Google'}</Text>
    </PressableScale>
  );

  function renderStep() {
    switch (step) {
      case 'email':
        return (
          <>
            <StepHeader title="Log in or sign up" subtitle="One account for printing, tracking and payments." />
            {googleButton}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or use email</Text>
              <View style={styles.dividerLine} />
            </View>
            <TextField
              label="Email address"
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                if (fieldErrors.email) setFieldErrors({});
              }}
              error={fieldErrors.email}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              placeholder="you@college.edu"
              returnKeyType="go"
              onSubmitEditing={submitEmail}
            />
            <ErrorNote message={error} />
            <Button variant="brand" label="Continue" loading={loading} onPress={submitEmail} />
            <Pressable accessibilityRole="link" onPress={() => router.replace('/(tabs)')} style={styles.guest} hitSlop={Space.sm}>
              <Text style={styles.guestText}>
                Just looking? <Text style={styles.link}>Explore without an account</Text>
              </Text>
            </Pressable>
          </>
        );

      case 'password':
        return (
          <>
            <StepHeader title="Welcome back" subtitle="Enter your password to log in." onBack={goBack} />
            <EmailChip email={normalizedEmail} onChange={goBack} />
            <TextField
              label="Password"
              password
              autoFocus
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (fieldErrors.password) setFieldErrors({});
              }}
              error={fieldErrors.password}
              autoComplete="current-password"
              textContentType="password"
              placeholder="Your password"
              returnKeyType="go"
              onSubmitEditing={submitPassword}
            />
            <Pressable accessibilityRole="button" onPress={() => startReset('password')} disabled={loading} hitSlop={Space.sm} style={styles.forgot}>
              <Text style={styles.link}>Forgot password?</Text>
            </Pressable>
            <ErrorNote message={error} />
            <Button variant="brand" label="Log in" loading={loading} onPress={submitPassword} />
            {hasGoogle ? (
              <Pressable accessibilityRole="button" onPress={google} style={styles.guest} hitSlop={Space.sm}>
                <Text style={styles.guestText}>
                  Or <Text style={styles.link}>continue with Google</Text>
                </Text>
              </Pressable>
            ) : null}
          </>
        );

      case 'google':
        return (
          <>
            <StepHeader title="Continue with Google" subtitle="This email is linked to a Google account. Use Google to log in, no password needed." onBack={goBack} />
            <EmailChip email={normalizedEmail} onChange={goBack} />
            <ErrorNote message={error} />
            {googleButton}
            <Pressable accessibilityRole="button" onPress={() => startReset('google')} disabled={loading} style={styles.guest} hitSlop={Space.sm}>
              <Text style={styles.guestText}>
                Prefer a password? <Text style={styles.link}>Set one with an email code</Text>
              </Text>
            </Pressable>
          </>
        );

      case 'create':
        return (
          <>
            <StepHeader title="Create a password" subtitle="You’ll use it with your email to log in." onBack={goBack} progress={[1, 2]} />
            <EmailChip email={normalizedEmail} onChange={goBack} />
            <TextField
              label="Password"
              password
              autoFocus
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (fieldErrors.password) setFieldErrors({});
              }}
              error={fieldErrors.password}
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
              label="Confirm password"
              password
              value={confirm}
              onChangeText={(t) => {
                setConfirm(t);
                if (fieldErrors.confirm) setFieldErrors({});
              }}
              error={fieldErrors.confirm}
              hint={confirm && confirm === password ? 'Passwords match' : null}
              autoComplete="new-password"
              textContentType="newPassword"
              placeholder="Type it again"
              returnKeyType="go"
              onSubmitEditing={submitCreate}
            />
            <ErrorNote message={error} />
            <Button variant="brand" label="Send verification code" loading={loading} onPress={submitCreate} />
          </>
        );

      case 'otp':
        return (
          <>
            <StepHeader
              title="Check your email"
              subtitle={
                <>
                  Enter the 6-digit code we sent to <Text style={styles.strong}>{normalizedEmail}</Text>
                </>
              }
              onBack={goBack}
              progress={[2, 2]}
            />
            <OtpInput
              value={code}
              error={Boolean(error)}
              onChange={(v) => {
                setCode(v);
                if (error) setError('');
                if (v.length === 6) verify(v);
              }}
            />
            <ErrorNote message={error} />
            <Button variant="brand" label="Verify & create account" onPress={() => verify()} loading={loading} disabled={code.length !== 6} />
            <View style={styles.otpFooter}>
              <Pressable accessibilityRole="button" disabled={cooldown > 0 || loading} onPress={resend} hitSlop={Space.sm}>
                <Text style={styles.guestText}>
                  Didn’t get it?{' '}
                  <Text style={[styles.link, cooldown > 0 && styles.linkDisabled, Typography.tabularNums]}>
                    {cooldown > 0 ? `Resend in 0:${String(cooldown).padStart(2, '0')}` : 'Resend code'}
                  </Text>
                </Text>
              </Pressable>
              <Text style={styles.fine}>Code expires in 10 minutes. Check spam if it’s not in your inbox.</Text>
            </View>
          </>
        );

      case 'resetCode':
        return (
          <>
            <StepHeader
              title={resetFrom === 'google' ? 'Set a password' : 'Reset your password'}
              subtitle={
                <>
                  Enter the 6-digit code we sent to <Text style={styles.strong}>{normalizedEmail}</Text>
                </>
              }
              onBack={goBack}
              progress={[1, 2]}
            />
            <OtpInput
              value={code}
              error={Boolean(error)}
              onChange={(v) => {
                setCode(v);
                if (error) setError('');
                if (v.length === 6) verifyReset(v);
              }}
            />
            <ErrorNote message={error} />
            <Button variant="brand" label="Continue" onPress={() => verifyReset()} loading={loading} disabled={code.length !== 6} />
            <View style={styles.otpFooter}>
              <Pressable accessibilityRole="button" disabled={cooldown > 0 || loading} onPress={resendReset} hitSlop={Space.sm}>
                <Text style={styles.guestText}>
                  Didn’t get it?{' '}
                  <Text style={[styles.link, cooldown > 0 && styles.linkDisabled, Typography.tabularNums]}>
                    {cooldown > 0 ? `Resend in 0:${String(cooldown).padStart(2, '0')}` : 'Resend code'}
                  </Text>
                </Text>
              </Pressable>
              <Text style={styles.fine}>Code expires in 10 minutes. Check spam if it’s not in your inbox.</Text>
            </View>
          </>
        );

      case 'resetPassword':
        return (
          <>
            <StepHeader title="Choose a new password" subtitle="Use at least 8 characters. You’ll be logged in right after." onBack={goBack} progress={[2, 2]} />
            <TextField
              label="New password"
              password
              autoFocus
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (fieldErrors.password) setFieldErrors({});
              }}
              error={fieldErrors.password}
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
              label="Confirm new password"
              password
              value={confirm}
              onChangeText={(t) => {
                setConfirm(t);
                if (fieldErrors.confirm) setFieldErrors({});
              }}
              error={fieldErrors.confirm}
              hint={confirm && confirm === password ? 'Passwords match' : null}
              autoComplete="new-password"
              textContentType="newPassword"
              placeholder="Type it again"
              returnKeyType="go"
              onSubmitEditing={submitReset}
            />
            <ErrorNote message={error} />
            <Button variant="brand" label="Save & log in" loading={loading} onPress={submitReset} />
          </>
        );

      case 'success':
        return (
          <View style={styles.success}>
            <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.successBadge}>
              <Check size={40} color={Palette.textInverse} strokeWidth={3} />
            </Animated.View>
            <Text style={styles.title}>{success.title}</Text>
            <Text style={[styles.subtitle, styles.center]}>{success.text}</Text>
          </View>
        );
    }
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <LinearGradient colors={[LightPalette.primary, LightPalette.primaryDeep]} style={StyleSheet.absoluteFill} />
      <View style={[styles.glow, styles.glowA]} pointerEvents="none" />
      <View style={[styles.glow, styles.glowB]} pointerEvents="none" />

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={[styles.hero, { paddingTop: insets.top + Space.md }]} onLayout={(e: LayoutChangeEvent) => setHeroHeight(e.nativeEvent.layout.height - insets.top)}>
          <Hero size={heroSize} />
        </View>

        <Animated.View layout={LinearTransition.duration(240)} style={[styles.panel, { paddingBottom: keyboardOpen ? Space.lg : Math.max(insets.bottom, Space.lg) }]}>
          <ScrollView
            style={styles.panelScroll}
            contentContainerStyle={styles.panelContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
            scrollEnabled={panelOverflows}
            onLayout={(e) => measurePanel('view', e.nativeEvent.layout.height)}
            onContentSizeChange={(_, h) => measurePanel('content', h)}>
            <Animated.View key={step} entering={entering} exiting={exiting} style={styles.stepBody}>
              {renderStep()}
            </Animated.View>
            {step === 'email' ? (
              <View style={styles.trustFoot}>
                <Lock size={12} color={Palette.textMuted} strokeWidth={2.4} />
                <Text style={styles.trustFootText}>Private by default. Deleted after delivery.</Text>
              </View>
            ) : null}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ----------------------------------------------------------------------------------- styles */

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  root: { flex: 1, backgroundColor: LightPalette.primary },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  glow: { position: 'absolute', borderRadius: Radii.pill, backgroundColor: Palette.heroGlow },
  glowA: { width: 320, height: 320, top: -150, right: -120, opacity: 0.22 },
  glowB: { width: 220, height: 220, top: 180, left: -140, opacity: 0.12 },

  /* hero */
  hero: { flex: 1, minHeight: 0, overflow: 'hidden', paddingHorizontal: Layout.screenPadding + Space.xs },
  heroInner: { flex: 1, paddingBottom: Space.xxl },
  artSlot: { flex: 1, minHeight: Space.lg, alignItems: 'flex-end', justifyContent: 'center' },
  heroLogoOnly: { flex: 1, justifyContent: 'center' },
  heroCopy: { gap: Space.sm, maxWidth: 360 },
  heroTitle: { ...Typography.display, color: Palette.textInverse },
  heroSub: { ...Typography.body, color: Palette.inverseMuted, maxWidth: '78%' },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginTop: Space.sm,
    paddingVertical: Space.xs + 2,
    paddingHorizontal: Space.xxs,
    borderRadius: Radii.pill,
    backgroundColor: Palette.onBrandGlass,
    borderWidth: 1,
    borderColor: Palette.onBrandBorder,
  },
  trustChip: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, paddingHorizontal: Space.sm - 2 },
  trustDivider: { width: 1, height: Space.md + 2, backgroundColor: Palette.onBrandBorder },
  trustText: { ...Typography.chip, color: Palette.textInverse, flexShrink: 1 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  brand: { ...Typography.sectionTitle, fontFamily: Fonts.extrabold, color: Palette.textInverse },

  /* hero illustration */
  art: { width: 150, height: 140 },
  doc: {
    position: 'absolute',
    right: Space.md,
    top: Space.xs,
    width: 92,
    height: 118,
    borderRadius: Radii.xs,
    backgroundColor: LightPalette.surface,
    padding: Space.sm + 2,
    gap: Space.xs + 1,
    transform: [{ rotate: '8deg' }],
    ...Elevation.floating,
  },
  docHeader: { height: 7, width: '64%', borderRadius: Radii.pill, backgroundColor: LightPalette.primaryBright },
  docLine: { height: 4, width: '100%', borderRadius: Radii.pill, backgroundColor: LightPalette.surfaceSubtle },
  docLineShort: { width: '58%' },
  docPhoto: { flex: 1, marginTop: Space.xxs, borderRadius: Space.xs, backgroundColor: LightPalette.primarySoft },
  etaChip: {
    position: 'absolute',
    left: Space.xs,
    bottom: Space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    borderRadius: Radii.pill,
    backgroundColor: LightPalette.surface,
    transform: [{ rotate: '-6deg' }],
    ...Elevation.floating,
  },
  etaText: { ...Typography.label, fontFamily: Fonts.extrabold, color: LightPalette.primaryInk },

  /* panel */
  panel: {
    flexShrink: 1,
    backgroundColor: Palette.surface,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    ...Elevation.floating,
  },
  panelScroll: { flexGrow: 0, flexShrink: 1 },
  panelContent: { paddingHorizontal: Layout.screenPadding + Space.xs, paddingTop: Space.xxl, width: '100%', maxWidth: 520, alignSelf: 'center' },
  stepBody: { gap: Space.lg },
  stepHeader: { gap: Space.xs },
  stepTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Space.sm, marginTop: -Space.sm },
  backBtn: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    marginLeft: -Space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.pill,
  },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  progressDot: { width: 18, height: 4, borderRadius: Radii.pill, backgroundColor: Palette.surfaceSubtle },
  progressDotOn: { backgroundColor: Palette.primaryBright },
  progressText: { ...Typography.caption, color: Palette.textMuted, marginLeft: Space.xs },
  title: { ...Typography.heroTitle, color: Palette.textPrimary },
  subtitle: { ...Typography.body, color: Palette.textMuted },
  strong: { fontFamily: Fonts.bold, color: Palette.textPrimary },
  emailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  emailChipText: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },

  googleBtn: {
    minHeight: Layout.buttonHeight,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.md,
    backgroundColor: Palette.surface,
  },
  googleText: { ...Typography.button, color: Palette.textPrimary },
  divider: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  dividerLine: { flex: 1, height: 1, backgroundColor: Palette.border },
  dividerText: { ...Typography.caption, color: Palette.textMuted },

  forgot: { alignSelf: 'flex-end', minHeight: Layout.minTouchTarget - Space.md, justifyContent: 'center', marginTop: -Space.md },
  guest: { minHeight: Layout.minTouchTarget, alignItems: 'center', justifyContent: 'center', marginTop: -Space.xs },
  guestText: { ...Typography.body, color: Palette.textMuted, textAlign: 'center' },
  link: { fontFamily: Fonts.bold, color: Palette.primaryBright },
  linkDisabled: { color: Palette.textMuted },
  fine: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center' },
  trustFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, marginTop: Space.xs, paddingHorizontal: Space.md },
  trustFootText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, textAlign: 'center' },

  otpFooter: { alignItems: 'center', gap: Space.sm },

  success: { alignItems: 'center', paddingVertical: Space.xxl, gap: Space.sm },
  successBadge: { width: 84, height: 84, borderRadius: Radii.pill, backgroundColor: Palette.slaFill, alignItems: 'center', justifyContent: 'center', marginBottom: Space.md },
}));
