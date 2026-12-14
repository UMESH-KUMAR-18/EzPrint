import Constants from 'expo-constants';
import { Platform } from 'react-native';

export interface HealthStatus {
  status: string;
  app_name: string;
  version: string;
  environment: string;
  database: 'connected' | 'disconnected';
  database_error?: string | null;
}

export interface PinCodeCheckResult {
  pin_code: string;
  serviceable: boolean;
  sla_hours: number;
  message: string;
}

/**
 * Resolves the FastAPI base URL for physical devices (Expo Go over LAN),
 * Android/iOS emulators, and Web browsers.
 */
export function getApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host) {
      return `http://${host}:8000/api/v1`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000/api/v1';
  }

  return 'http://localhost:8000/api/v1';
}

export async function fetchHealthStatus(): Promise<HealthStatus> {
  const response = await fetch(`${getApiBaseUrl()}/health`);
  if (!response.ok) {
    throw new Error(`Backend responded with status ${response.status}`);
  }
  return (await response.json()) as HealthStatus;
}

export async function checkPinCodeServiceability(
  pinCode: string
): Promise<PinCodeCheckResult> {
  const response = await fetch(
    `${getApiBaseUrl()}/serviceability/check/${encodeURIComponent(pinCode.trim())}`
  );
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail ?? `Request failed (${response.status})`;
    throw new Error(detail);
  }
  return (await response.json()) as PinCodeCheckResult;
}
