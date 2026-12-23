import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Fonts, Palette } from '@/constants/designTokens';
import { AuthProvider } from '@/context/AuthContext';
import { DeliveryProvider } from '@/context/DeliveryContext';
import { OrderDraftProvider } from '@/context/OrderDraftContext';
import { ToastProvider } from '@/context/ToastContext';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Keys must match `Fonts` in designTokens.ts. */
const FontAssets = {
  [Fonts.regular]: PlusJakartaSans_400Regular,
  [Fonts.medium]: PlusJakartaSans_500Medium,
  [Fonts.semibold]: PlusJakartaSans_600SemiBold,
  [Fonts.bold]: PlusJakartaSans_700Bold,
  [Fonts.extrabold]: PlusJakartaSans_800ExtraBold,
};

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: Palette.canvas, primary: Palette.primary },
};

export default function RootLayout() {
  // The native splash stays up (preventAutoHideAsync) until fonts are ready — no flash of system font.
  const [fontsLoaded, fontError] = useFonts(FontAssets);
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={styles.fill}>
      {/* Owns keyboard insets on both platforms (Android's own resize is turned off), so screens
          never double-offset the keyboard and leave a blank band above it. */}
      <KeyboardProvider>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <ToastProvider>
            <AuthProvider>
              <DeliveryProvider>
                <OrderDraftProvider>
                  <StatusBar style="dark" />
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
                    <Stack.Screen name="location-picker" options={{ animation: 'slide_from_bottom' }} />
                  </Stack>
                </OrderDraftProvider>
              </DeliveryProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
