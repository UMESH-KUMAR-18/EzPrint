import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import * as Google from 'expo-auth-session/providers/google';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import {
  AuthTokens,
  googleAndroidClientId,
  googleIosClientId,
  googlePlatformClientId,
  googleWebClientId,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  restoreAuthSession,
  storeAuthTokens,
  verifyEmailCode,
} from '@/services/auth';
import {
  Elevation,
  HapticsPolicy,
  Layout,
  Motion,
  Palette,
  Radii,
  Space,
  Typography,
} from '@/constants/designTokens';

WebBrowser.maybeCompleteAuthSession();

type AuthMode = 'signin' | 'signup';
type AuthStage = 'form' | 'verification';

const UNCONFIGURED_GOOGLE_CLIENT_ID = 'unconfigured.apps.googleusercontent.com';
const googleClientIdEnvName =
  Platform.select({
    android: 'GOOGLE_ANDROID_CLIENT_ID',
    ios: 'GOOGLE_IOS_CLIENT_ID',
    default: 'GOOGLE_WEB_CLIENT_ID',
  }) ?? 'GOOGLE_WEB_CLIENT_ID';

function GoogleMark() {
  return (
    <View style={styles.googleMark}>
      <Text style={styles.googleMarkText}>G</Text>
    </View>
  );
}

function AnimatedButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
  icon,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  busy?: boolean;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  const trigger = () => {
    if (disabled) return;
    const policy = secondary ? HapticsPolicy.pillToggle : HapticsPolicy.primaryCta;
    void Haptics.impactAsync(
      policy === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
    );
    onPress();
  };

  return (
    <Animated.View style={[styles.buttonAnimated, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={trigger}
        onPressIn={() => {
          scale.set(withSpring(Motion.pressScale, Motion.snappySpring));
        }}
        onPressOut={() => {
          scale.set(withSpring(1, Motion.snappySpring));
        }}
        style={[
          styles.button,
          secondary ? styles.secondaryButton : styles.primaryButton,
          disabled && styles.buttonDisabled,
        ]}>
        {busy ? <ActivityIndicator color={secondary ? Palette.primary : Palette.ctaText} /> : icon}
        <Text style={secondary ? styles.secondaryButtonText : styles.primaryButtonText}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export default function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [stage, setStage] = useState<AuthStage>('form');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: googleWebClientId || UNCONFIGURED_GOOGLE_CLIENT_ID,
    androidClientId: googleAndroidClientId || UNCONFIGURED_GOOGLE_CLIENT_ID,
    iosClientId: googleIosClientId || UNCONFIGURED_GOOGLE_CLIENT_ID,
    scopes: ['openid', 'profile', 'email'],
  });

  const normalizedEmail = useMemo(() => email.trim().toLowerCase(), [email]);

  const completeSignIn = useCallback(async (action: () => Promise<AuthTokens>) => {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const tokens = await action();
      await storeAuthTokens(tokens);
      router.replace('/home');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (response?.type !== 'success') return;
    const idToken = response.authentication?.idToken ?? response.params?.id_token;
    void Promise.resolve().then(() => {
      if (!idToken) {
        setError("Google didn't return a verified sign-in token. Please try again.");
      } else {
        void completeSignIn(() => signInWithGoogle(idToken));
      }
    });
  }, [completeSignIn, response]);

  useEffect(() => {
    let active = true;
    void restoreAuthSession()
      .then((restored) => {
        if (active && restored) router.replace('/home');
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'Could not restore your session.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitForm() {
    setError('');
    setMessage('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Enter a valid email address to continue.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError('Those passwords don’t match yet.');
        return;
      }
      setLoading(true);
      try {
        const result = await registerWithEmail(normalizedEmail, password, fullName);
        setStage('verification');
        setMessage(result.message);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'We couldn’t start signup.');
      } finally {
        setLoading(false);
      }
      return;
    }
    await completeSignIn(() => signInWithEmail(normalizedEmail, password));
  }

  async function submitCode() {
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    await completeSignIn(() => verifyEmailCode(normalizedEmail, code));
  }

  async function requestAnotherCode() {
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const result = await registerWithEmail(normalizedEmail, password, fullName);
      setMessage(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'We couldn’t resend the code.');
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMode(nextMode);
    setStage('form');
    setError('');
    setMessage('');
  }

  const busy = loading || response?.type === 'success';

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.page}>
            <View style={styles.hero}>
              <View style={styles.heroGlow} />
              <View style={styles.topBar}>
                <View style={styles.wordmark}>
                  <View style={styles.logoTile}>
                    <Text style={styles.logoGlyph}>e</Text>
                  </View>
                  <Text style={styles.wordmarkText}>EzPrint</Text>
                </View>
                <View style={styles.slaBadge}>
                  <View style={styles.slaDot} />
                  <Text style={styles.slaText}>24-HR DELIVERY PROMISE</Text>
                </View>
              </View>

              <View style={styles.heroCopy}>
                <Text style={styles.eyebrow}>YOUR CAMPUS, PRINT-READY</Text>
                <Text style={styles.heroTitle}>
                  Big deadlines.{'\n'}Zero print-shop runs.
                </Text>
                <Text style={styles.heroSubtitle}>
                  Upload your PDFs. Get doorstep prints within 24 hours in supported areas.
                </Text>
              </View>

              <View style={styles.deliveryPreview} accessibilityLabel="Print delivery preview">
                <View style={styles.previewDocument}>
                  <View style={styles.previewDocumentMark} />
                  <View style={styles.previewDocumentLine} />
                  <View style={styles.previewDocumentLineShort} />
                </View>
                <View>
                  <Text style={styles.deliveryTitle}>Print-ready, delivered.</Text>
                  <Text style={styles.deliverySubtitle}>Your doorstep, within 24 hours.</Text>
                </View>
                <View style={styles.deliveryCheck}>
                  <Text style={styles.deliveryCheckText}>✓</Text>
                </View>
              </View>
            </View>

            <View style={styles.authCard}>
              {stage === 'verification' ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setStage('form');
                      setError('');
                      setMessage('');
                    }}
                    style={styles.backButton}>
                    <Text style={styles.backButtonText}>‹</Text>
                    <Text style={styles.backLabel}>Back</Text>
                  </Pressable>
                  <Text style={styles.cardTitle}>Check your inbox.</Text>
                  <Text style={styles.cardSubtitle}>
                    We sent a 6-digit verification code to{' '}
                    <Text style={styles.emailEmphasis}>{normalizedEmail}</Text>.
                  </Text>
                  <Text style={styles.fieldLabel}>VERIFICATION CODE</Text>
                  <TextInput
                    accessibilityLabel="6-digit verification code"
                    autoComplete="one-time-code"
                    keyboardType="number-pad"
                    maxLength={6}
                    onChangeText={(value) => {
                      setCode(value.replace(/\D/g, ''));
                      setError('');
                    }}
                    placeholder="000000"
                    placeholderTextColor={Palette.textMuted}
                    style={[styles.input, styles.codeInput, Typography.tabularNums]}
                    textContentType="oneTimeCode"
                    value={code}
                  />
                  <AnimatedButton
                    disabled={busy}
                    busy={loading}
                    label={loading ? 'Verifying…' : 'Verify & create account'}
                    onPress={() => void submitCode()}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void requestAnotherCode()}
                    style={styles.resendButton}>
                    <Text style={styles.resendText}>
                      Didn’t get it? <Text style={styles.resendEmphasis}>Send a new code</Text>
                    </Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={styles.cardTitle}>
                    {mode === 'signin' ? 'Welcome back.' : 'Let’s get you set up.'}
                  </Text>
                  <Text style={styles.cardSubtitle}>
                    {mode === 'signin'
                      ? 'Sign in to pick up right where you left off.'
                      : 'Create an account. Your next deadline says thanks.'}
                  </Text>

                  <View style={styles.modeSwitch}>
                    <Pressable
                      accessibilityRole="tab"
                      accessibilityState={{ selected: mode === 'signin' }}
                      onPress={() => changeMode('signin')}
                      style={[styles.modeTab, mode === 'signin' && styles.modeTabActive]}>
                      <Text style={[styles.modeTabText, mode === 'signin' && styles.modeTabTextActive]}>
                        Sign in
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="tab"
                      accessibilityState={{ selected: mode === 'signup' }}
                      onPress={() => changeMode('signup')}
                      style={[styles.modeTab, mode === 'signup' && styles.modeTabActive]}>
                      <Text style={[styles.modeTabText, mode === 'signup' && styles.modeTabTextActive]}>
                        Create account
                      </Text>
                    </Pressable>
                  </View>

                  {mode === 'signup' ? (
                    <Field
                      autoComplete="name"
                      label="YOUR NAME"
                      onChangeText={setFullName}
                      placeholder="What should we call you?"
                      value={fullName}
                    />
                  ) : null}
                  <Field
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    label="EMAIL ADDRESS"
                    onChangeText={(value) => {
                      setEmail(value);
                      setError('');
                    }}
                    placeholder="you@college.edu"
                    value={email}
                  />
                  <Field
                    autoCapitalize="none"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    label="PASSWORD"
                    onChangeText={setPassword}
                    placeholder="At least 8 characters"
                    secureTextEntry={!showPassword}
                    value={password}
                    rightAction={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                        hitSlop={Space.sm}
                        onPress={() => setShowPassword(!showPassword)}>
                        <Text style={styles.showPassword}>
                          {showPassword ? 'HIDE' : 'SHOW'}
                        </Text>
                      </Pressable>
                    }
                  />
                  {mode === 'signup' ? (
                    <Field
                      autoCapitalize="none"
                      autoComplete="new-password"
                      label="CONFIRM PASSWORD"
                      onChangeText={setConfirmPassword}
                      placeholder="Type your password again"
                      secureTextEntry={!showPassword}
                      value={confirmPassword}
                    />
                  ) : null}

                  {error ? (
                    <View accessibilityRole="alert" style={styles.feedbackError}>
                      <Text style={styles.feedbackErrorText}>{error}</Text>
                    </View>
                  ) : null}
                  {message ? (
                    <View accessibilityRole="status" style={styles.feedbackSuccess}>
                      <Text style={styles.feedbackSuccessText}>{message}</Text>
                    </View>
                  ) : null}

                  <AnimatedButton
                    disabled={busy}
                    busy={loading}
                    label={
                      loading
                        ? mode === 'signin'
                          ? 'Signing in…'
                          : 'Sending your code…'
                        : mode === 'signin'
                          ? 'Sign in'
                          : 'Create your account'
                    }
                    onPress={() => void submitForm()}
                  />

                  <View style={styles.divider}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>OR CONTINUE WITH</Text>
                    <View style={styles.dividerLine} />
                  </View>

                  <AnimatedButton
                    disabled={busy || !request || !googlePlatformClientId}
                    busy={loading}
                    icon={<GoogleMark />}
                    label="Continue with Google"
                    onPress={() => {
                      if (!googlePlatformClientId) {
                        setError(`Add ${googleClientIdEnvName} to the project root .env to enable Google sign-in.`);
                        return;
                      }
                      void promptAsync();
                    }}
                    secondary
                  />
                  {!googlePlatformClientId ? (
                    <Text style={styles.googleSetupHint}>
                      Google sign-in needs {googleClientIdEnvName} in the root .env.
                    </Text>
                  ) : null}
                </>
              )}

              {error && stage === 'verification' ? (
                <View accessibilityRole="alert" style={styles.feedbackError}>
                  <Text style={styles.feedbackErrorText}>{error}</Text>
                </View>
              ) : null}
              {message && stage === 'verification' ? (
                <View accessibilityRole="status" style={styles.feedbackSuccess}>
                  <Text style={styles.feedbackSuccessText}>{message}</Text>
                </View>
              ) : null}

              <View style={styles.guestRow}>
                <View style={styles.guestDivider} />
                <Text style={styles.guestPrompt}>Just browsing?</Text>
                <View style={styles.guestDivider} />
              </View>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/home')}
                style={styles.guestButton}>
                <Text style={styles.guestButtonText}>Continue as a guest</Text>
                <Text style={styles.guestArrow}>→</Text>
              </Pressable>
              <Text style={styles.privacyNote}>
                Your documents stay yours. We only use your details to get your prints to you.
              </Text>
            </View>

            <View style={styles.footer}>
              <Text style={styles.footerText}>Made for the night-before, not the night-before-the-night-before.</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  rightAction,
  ...inputProps
}: ComponentProps<typeof TextInput> & {
  label: string;
  rightAction?: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput
          placeholderTextColor={Palette.textMuted}
          style={styles.input}
          {...inputProps}
        />
        {rightAction}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.canvas,
  },
  keyboardAvoider: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: Space.lg,
    paddingBottom: Space.xxxl,
  },
  page: {
    width: '100%',
    maxWidth: Layout.maxContentWidth,
    alignItems: 'center',
  },
  hero: {
    width: '100%',
    minHeight: 330,
    overflow: 'hidden',
    backgroundColor: Palette.primary,
    borderRadius: Radii.sheet,
    paddingHorizontal: Space.xxl,
    paddingTop: Space.xl,
    paddingBottom: Space.xxl,
  },
  heroGlow: {
    position: 'absolute',
    right: -80,
    top: -130,
    width: 330,
    height: 330,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.primaryBright,
    opacity: 0.6,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 1,
  },
  wordmark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  logoTile: {
    width: 36,
    height: 36,
    borderRadius: Radii.sm,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: {
    color: Palette.primary,
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '900',
  },
  wordmarkText: {
    color: Palette.textInverse,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  slaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Space.md,
    backgroundColor: Palette.primarySoft,
    borderRadius: Radii.pill,
  },
  slaDot: {
    width: 7,
    height: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryBright,
  },
  slaText: {
    color: Palette.primaryBright,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  heroCopy: {
    marginTop: Space.xxxl,
    maxWidth: 560,
    zIndex: 1,
  },
  eyebrow: {
    color: Palette.skeletonHighlight,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
    marginBottom: Space.sm,
  },
  heroTitle: {
    ...Typography.heroTitle,
    color: Palette.textInverse,
    fontSize: 32,
    lineHeight: 37,
    letterSpacing: -1,
  },
  heroSubtitle: {
    ...Typography.body,
    color: Palette.skeletonHighlight,
    marginTop: Space.sm,
    maxWidth: 300,
  },
  deliveryPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surface,
    borderRadius: Radii.md,
    gap: Space.md,
    marginTop: Space.xl,
    maxWidth: 300,
    padding: Space.md,
    ...Elevation.card,
  },
  previewDocument: {
    width: 32,
    height: 40,
    borderRadius: Radii.xs,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.primarySoft,
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.xs,
  },
  previewDocumentMark: {
    width: '75%',
    height: 4,
    borderRadius: Radii.pill,
    backgroundColor: Palette.primaryBright,
  },
  previewDocumentLine: {
    width: '100%',
    height: 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.borderStrong,
  },
  previewDocumentLineShort: {
    width: '65%',
    height: 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.borderStrong,
  },
  deliveryCheck: {
    width: 28,
    height: 28,
    borderRadius: Radii.sm,
    backgroundColor: Palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deliveryCheckText: {
    color: Palette.primary,
    fontWeight: '900',
  },
  deliveryTitle: {
    ...Typography.caption,
    color: Palette.textPrimary,
  },
  deliverySubtitle: {
    fontSize: 10,
    color: Palette.textMuted,
    marginTop: Space.xxs,
  },
  authCard: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: Palette.surface,
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: Radii.sheet,
    padding: Space.xxl,
    marginTop: -Space.xxl,
    zIndex: 2,
    ...Elevation.card,
  },
  cardTitle: {
    ...Typography.sectionTitle,
    color: Palette.textPrimary,
    fontSize: 23,
    lineHeight: 29,
    letterSpacing: -0.6,
  },
  cardSubtitle: {
    ...Typography.body,
    color: Palette.textMuted,
    marginTop: Space.xs,
    marginBottom: Space.xl,
  },
  modeSwitch: {
    flexDirection: 'row',
    padding: Space.xs,
    borderRadius: Radii.md,
    backgroundColor: Palette.canvas,
    marginBottom: Space.xl,
  },
  modeTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: Layout.minTouchTarget,
    borderRadius: Radii.sm,
  },
  modeTabActive: {
    backgroundColor: Palette.surface,
    borderColor: Palette.border,
    borderWidth: 1,
  },
  modeTabText: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  modeTabTextActive: {
    color: Palette.primary,
  },
  field: {
    marginBottom: Space.md,
  },
  fieldLabel: {
    ...Typography.micro,
    color: Palette.textMuted,
    marginBottom: Space.xs,
  },
  inputWrap: {
    minHeight: Layout.minTouchTarget + Space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    borderColor: Palette.border,
    borderWidth: 1,
    borderRadius: Radii.sm,
    paddingHorizontal: Space.md,
    backgroundColor: Palette.surface,
  },
  input: {
    ...Typography.body,
    flex: 1,
    minHeight: Layout.minTouchTarget,
    color: Palette.textPrimary,
    paddingVertical: Space.sm,
  },
  showPassword: {
    ...Typography.micro,
    color: Palette.primaryBright,
    paddingLeft: Space.sm,
  },
  buttonAnimated: {
    width: '100%',
  },
  button: {
    minHeight: Layout.minTouchTarget + Space.sm,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Space.sm,
    borderRadius: Radii.sm,
    paddingHorizontal: Space.lg,
  },
  primaryButton: {
    backgroundColor: Palette.cta,
  },
  secondaryButton: {
    backgroundColor: Palette.surface,
    borderColor: Palette.border,
    borderWidth: 1,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    ...Typography.body,
    color: Palette.ctaText,
    fontWeight: '800',
  },
  secondaryButtonText: {
    ...Typography.body,
    color: Palette.textPrimary,
    fontWeight: '700',
  },
  googleMark: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  googleMarkText: {
    color: Palette.primaryBright,
    fontSize: 14,
    fontWeight: '800',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginVertical: Space.lg,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Palette.border,
  },
  dividerText: {
    ...Typography.micro,
    color: Palette.textMuted,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  googleSetupHint: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
    marginTop: Space.sm,
  },
  feedbackError: {
    padding: Space.md,
    borderRadius: Radii.sm,
    backgroundColor: Palette.errorSoft,
    marginBottom: Space.md,
  },
  feedbackErrorText: {
    ...Typography.caption,
    color: Palette.error,
  },
  feedbackSuccess: {
    padding: Space.md,
    borderRadius: Radii.sm,
    backgroundColor: Palette.slaSoft,
    marginBottom: Space.md,
  },
  feedbackSuccessText: {
    ...Typography.caption,
    color: Palette.slaSuccess,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginTop: Space.xl,
    marginBottom: Space.xs,
  },
  guestDivider: {
    flex: 1,
    height: 1,
    backgroundColor: Palette.border,
  },
  guestPrompt: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  guestButton: {
    minHeight: Layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xs,
  },
  guestButtonText: {
    ...Typography.body,
    color: Palette.primaryBright,
    fontWeight: '700',
  },
  guestArrow: {
    color: Palette.primaryBright,
    fontSize: 18,
  },
  privacyNote: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
    marginTop: Space.sm,
    fontWeight: '400',
  },
  footer: {
    maxWidth: 500,
    paddingHorizontal: Space.lg,
    paddingTop: Space.lg,
  },
  footerText: {
    ...Typography.caption,
    color: Palette.textMuted,
    textAlign: 'center',
  },
  codeInput: {
    letterSpacing: 10,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: Space.lg,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: Layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    marginBottom: Space.sm,
  },
  backButtonText: {
    color: Palette.primaryBright,
    fontSize: 27,
  },
  backLabel: {
    ...Typography.caption,
    color: Palette.primaryBright,
  },
  emailEmphasis: {
    color: Palette.textPrimary,
    fontWeight: '700',
  },
  resendButton: {
    minHeight: Layout.minTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Space.sm,
  },
  resendText: {
    ...Typography.caption,
    color: Palette.textMuted,
  },
  resendEmphasis: {
    color: Palette.primaryBright,
    fontWeight: '700',
  },
});
