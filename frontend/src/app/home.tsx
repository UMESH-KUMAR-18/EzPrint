import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Palette, Radii, Space } from '@/constants/designTokens';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import {
  checkPinCodeServiceability,
  fetchHealthStatus,
  getApiBaseUrl,
  type HealthStatus,
} from '@/services/api';

export default function HomeScreen() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);

  const [pinCode, setPinCode] = useState('');
  const [pinResult, setPinResult] = useState<string | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    setHealthError(null);
    try {
      const data = await fetchHealthStatus();
      setHealth(data);
    } catch (error) {
      setHealth(null);
      setHealthError(
        error instanceof Error ? error.message : 'Unable to reach FastAPI server'
      );
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((data) => {
        if (!active) return;
        setHealth(data);
        setHealthError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setHealth(null);
        setHealthError(
          error instanceof Error ? error.message : 'Unable to reach FastAPI server'
        );
      })
      .finally(() => {
        if (active) setLoadingHealth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCheckPin = async () => {
    if (!pinCode.trim()) {
      setPinResult('Enter a delivery pin code to verify 24-hour SLA availability.');
      return;
    }
    setCheckingPin(true);
    setPinResult(null);
    try {
      const res = await checkPinCodeServiceability(pinCode);
      setPinResult(res.message);
    } catch (error) {
      setPinResult(
        error instanceof Error ? error.message : 'Serviceability check failed'
      );
    } finally {
      setCheckingPin(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <ThemedView style={styles.header}>
            <ThemedText type="title">EzPrint</ThemedText>
            <ThemedText type="small" style={styles.subtitle}>
              On-Demand Document Printing • 24-Hour Doorstep SLA
            </ThemedText>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="subtitle">Backend & Database Status</ThemedText>
            <ThemedText type="code" style={styles.urlText}>
              {getApiBaseUrl()}
            </ThemedText>

            {loadingHealth ? (
              <ActivityIndicator />
            ) : health ? (
              <ThemedView type="backgroundElement" style={styles.statusGroup}>
                <ThemedText type="small">
                  API: {health.app_name} ({health.status})
                </ThemedText>
                <ThemedText type="small">
                  PostgreSQL: {health.database}
                  {health.database_error ? ` (${health.database_error})` : ''}
                </ThemedText>
              </ThemedView>
            ) : (
              <ThemedText type="small">
                Offline: {healthError ?? 'Cannot connect to backend'}
              </ThemedText>
            )}

            <Pressable style={styles.button} onPress={loadHealth}>
              <ThemedText style={styles.buttonText}>Refresh Connection</ThemedText>
            </Pressable>
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="subtitle">Pin-Code Serviceability Check</ThemedText>
            <TextInput
              style={styles.input}
              placeholder="Enter 6-digit pin code"
              placeholderTextColor="#888"
              keyboardType="number-pad"
              maxLength={12}
              value={pinCode}
              onChangeText={setPinCode}
            />
            <Pressable
              style={styles.button}
              onPress={handleCheckPin}
              disabled={checkingPin}>
              <ThemedText style={styles.buttonText}>
                {checkingPin ? 'Checking...' : 'Check Availability'}
              </ThemedText>
            </Pressable>
            {pinResult ? <ThemedText type="small">{pinResult}</ThemedText> : null}
          </ThemedView>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  scrollContent: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.one,
  },
  subtitle: {
    opacity: 0.75,
  },
  card: {
    padding: Spacing.four,
    borderRadius: Spacing.three,
    gap: Spacing.three,
  },
  statusGroup: {
    gap: Spacing.one,
  },
  urlText: {
    fontSize: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.sm,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm + 2,
    fontSize: 15,
    backgroundColor: Palette.surface,
    color: Palette.textPrimary,
  },
  button: {
    backgroundColor: Palette.cta,
    paddingVertical: Space.md,
    paddingHorizontal: Space.lg,
    borderRadius: Radii.sm,
    alignItems: 'center',
  },
  buttonText: {
    color: Palette.ctaText,
    fontWeight: '700',
  },
});
