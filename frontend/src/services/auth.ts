import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getApiBaseUrl } from '@/services/api';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string | null;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  refresh_expires_in: number;
  user: AuthUser;
}

interface ApiMessage {
  message: string;
  expires_in: number;
}

const ACCESS_TOKEN_KEY = 'ezprint.access-token';
const REFRESH_TOKEN_KEY = 'ezprint.refresh-token';

class AuthApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export const googleWebClientId =
  Constants.expoConfig?.extra?.googleWebClientId ||
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  '';
export const googleAndroidClientId =
  Constants.expoConfig?.extra?.googleAndroidClientId ||
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
  '';
export const googleIosClientId =
  Constants.expoConfig?.extra?.googleIosClientId ||
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
  '';
export const googlePlatformClientId =
  Platform.select({
    android: googleAndroidClientId,
    ios: googleIosClientId,
    default: googleWebClientId,
  }) ?? '';

async function request<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof payload === 'object' &&
      payload !== null &&
      'detail' in payload &&
      typeof payload.detail === 'string'
        ? payload.detail
        : `Request failed (${response.status})`;
    throw new AuthApiError(detail, response.status);
  }
  if (payload === null) throw new Error('The server returned an empty response.');
  return payload as T;
}

export function registerWithEmail(
  email: string,
  password: string,
  fullName: string
): Promise<ApiMessage> {
  return request('/auth/register', {
    email,
    password,
    full_name: fullName.trim() || null,
  });
}

export function verifyEmailCode(email: string, code: string): Promise<AuthTokens> {
  return request('/auth/verify-email', { email, code });
}

export function signInWithEmail(email: string, password: string): Promise<AuthTokens> {
  return request('/auth/login', { email, password });
}

export function signInWithGoogle(idToken: string): Promise<AuthTokens> {
  return request('/auth/google', { id_token: idToken });
}

export async function storeAuthTokens(tokens: AuthTokens): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage === 'undefined') {
      throw new Error('Secure token storage is unavailable in this browser.');
    }
    localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
    return;
  }
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.access_token);
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refresh_token);
}

async function getRefreshToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof localStorage === 'undefined'
      ? null
      : localStorage.getItem(REFRESH_TOKEN_KEY);
  }
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

async function clearAuthTokens(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
    return;
  }
  await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

export async function restoreAuthSession(): Promise<boolean> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return false;
  try {
    const tokens = await request<AuthTokens>('/auth/refresh', {
      refresh_token: refreshToken,
    });
    await storeAuthTokens(tokens);
    return true;
  } catch (error) {
    if (error instanceof AuthApiError && error.status === 401) {
      await clearAuthTokens();
      return false;
    }
    throw error;
  }
}
