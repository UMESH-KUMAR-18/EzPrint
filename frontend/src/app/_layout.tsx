import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/figtree';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Fonts, Themes } from '@/constants/designTokens';
import { AuthProvider } from '@/context/AuthContext';
import { DeliveryProvider } from '@/context/DeliveryContext';
import { OrderDraftProvider } from '@/context/OrderDraftContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Keys must match `Fonts` in designTokens.ts. */
const FontAssets = {
  [Fonts.regular]: Figtree_400Regular,
  [Fonts.medium]: Figtree_500Medium,
  [Fonts.semibold]: Figtree_600SemiBold,
  [Fonts.bold]: Figtree_700Bold,
  [Fonts.extrabold]: Figtree_800ExtraBold,
};

const navigationThemes = {
  light: {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: Themes.light.Palette.canvas, primary: Themes.light.Palette.primary },
  },
  dark: {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: Themes.dark.Palette.canvas,
      card: Themes.dark.Palette.surface,
      border: Themes.dark.Palette.border,
      text: Themes.dark.Palette.textPrimary,
      primary: Themes.dark.Palette.primaryInk,
    },
  },
};

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ThemedApp />
    </ThemeProvider>
  );
}

function ThemedApp() {
  const { Palette, scheme } = useTheme();
  // The window behind the app (seen during rotations and keyboard moves) matches the theme too.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(Palette.canvas).catch(() => undefined);
  }, [Palette]);

  // The native splash stays up (preventAutoHideAsync) until fonts are ready — no flash of system font.
  const [fontsLoaded, fontError] = useFonts(FontAssets);
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={styles.fill}>
      {/* Owns keyboard insets on both platforms (Android's own resize is turned off), so screens
          never double-offset the keyboard and leave a blank band above it. */}
      {/* Entrances, springs, shimmers and ambient loops all follow the phone's "reduce motion" setting. */}
      <ReducedMotionConfig mode={ReduceMotion.System} />
      <KeyboardProvider>
      <SafeAreaProvider>
        <NavigationThemeProvider value={navigationThemes[scheme]}>
          <ToastProvider>
            <AuthProvider>
              <DeliveryProvider>
                <OrderDraftProvider>
                  <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      animation: 'slide_from_right',
                      contentStyle: { backgroundColor: Palette.canvas },
                    }}>
                    <Stack.Screen name="index" options={{ animation: 'fade' }} />
                    <Stack.Screen name="auth" options={{ animation: 'fade_from_bottom' }} />
                    <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
                    <Stack.Screen name="service/[slug]" />
                    <Stack.Screen name="checkout" />
                    <Stack.Screen name="payment/[id]" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="order/[id]" />
                    <Stack.Screen name="addresses" />
                    <Stack.Screen name="help" />
                    <Stack.Screen name="change-password" />
                    <Stack.Screen name="location-picker" options={{ animation: 'slide_from_bottom' }} />
                  </Stack>
                </OrderDraftProvider>
              </DeliveryProvider>
            </AuthProvider>
          </ToastProvider>
        </NavigationThemeProvider>
      </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
