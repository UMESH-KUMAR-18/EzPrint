import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { kv } from '@/lib/kv';
import { getApiBaseUrl } from '@/services/api-base';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string | null;
  phone?: string | null;
  is_admin?: boolean;
  has_password?: boolean;
  has_google?: boolean;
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

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export const googleWebClientId: string =
  Constants.expoConfig?.extra?.googleWebClientId ||
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  '';
export const googleAndroidClientId: string =
  Constants.expoConfig?.extra?.googleAndroidClientId ||
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
  '';
export const googleIosClientId: string =
  Constants.expoConfig?.extra?.googleIosClientId ||
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
  '';
export const googlePlatformClientId =
  Platform.select({
    android: googleAndroidClientId,
    ios: googleIosClientId,
    default: googleWebClientId,
  }) ?? '';

export function detailFrom(payload: unknown, status: number): string {
  if (typeof payload === 'object' && payload !== null && 'detail' in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail.length) {
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : '';
      const msg = (first.msg ?? 'Invalid value').replace(/^Value error, /, '');
      return field && field !== 'body' ? `${field.replace(/_/g, ' ')}: ${msg}` : msg;
    }
  }
  if (status === 0) return "Can't reach EzPrint. Check your connection and try again.";
  return `Something went wrong (${status}). Please try again.`;
}

async function post<T>(path: string, body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(detailFrom(null, 0), 0);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(detailFrom(payload, response.status), response.status);
  if (payload === null) throw new Error('The server returned an empty response.');
  return payload as T;
}

export interface EmailStatus {
  exists: boolean;
  has_password: boolean;
  has_google: boolean;
}

/** Identifier-first sign-in: tells the app whether the next step is "password" or "create account". */
export function checkEmailStatus(email: string): Promise<EmailStatus> {
  return post('/auth/email-status', { email });
}

export function registerWithEmail(
  email: string,
  password: string,
  fullName = ''
): Promise<ApiMessage> {
  return post('/auth/register', { email, password, full_name: fullName.trim() || null });
}

export function verifyEmailCode(email: string, code: string): Promise<AuthTokens> {
  return post('/auth/verify-email', { email, code });
}

export function signInWithEmail(email: string, password: string): Promise<AuthTokens> {
  return post('/auth/login', { email, password });
}

/** Forgot password, step 1: email a 6-digit code to an existing account. */
export function requestPasswordReset(email: string): Promise<ApiMessage> {
  return post('/auth/password/forgot', { email });
}

/** Step 2: check the code before asking for a new password (wrong guesses count). */
export function verifyResetCode(email: string, code: string): Promise<ApiMessage> {
  return post('/auth/password/verify-code', { email, code });
}

/** Step 3: save the new password. Signs other devices out and returns a fresh session. */
export function resetPassword(email: string, code: string, newPassword: string): Promise<AuthTokens> {
  return post('/auth/password/reset', { email, code, new_password: newPassword });
}

export function signInWithGoogle(idToken: string): Promise<AuthTokens> {
  return post('/auth/google', { id_token: idToken });
}

export async function storeAuthTokens(tokens: AuthTokens): Promise<void> {
  await kv.set(ACCESS_TOKEN_KEY, tokens.access_token);
  await kv.set(REFRESH_TOKEN_KEY, tokens.refresh_token);
}

export function getAccessToken(): Promise<string | null> {
  return kv.get(ACCESS_TOKEN_KEY);
}

export async function clearAuthTokens(): Promise<void> {
  await kv.remove(ACCESS_TOKEN_KEY);
  await kv.remove(REFRESH_TOKEN_KEY);
}

let refreshInFlight: Promise<AuthTokens | null> | null = null;

/**
 * Rotate the refresh token. Returns null when the session is definitively over (401),
 * throws on network errors so callers can keep the user signed in offline.
 */
export function refreshSession(): Promise<AuthTokens | null> {
  refreshInFlight ??= (async () => {
    try {
      const refreshToken = await kv.get(REFRESH_TOKEN_KEY);
      if (!refreshToken) return null;
      try {
        const tokens = await post<AuthTokens>('/auth/refresh', { refresh_token: refreshToken });
        await storeAuthTokens(tokens);
        return tokens;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearAuthTokens();
          return null;
        }
        throw error;
      }
    } finally {
      setTimeout(() => {
        refreshInFlight = null;
      }, 0);
    }
  })();
  return refreshInFlight;
}

export async function restoreAuthSession(): Promise<boolean> {
  return (await refreshSession()) !== null;
}

export async function logout(): Promise<void> {
  const refreshToken = await kv.get(REFRESH_TOKEN_KEY);
  await clearAuthTokens();
  if (refreshToken) {
    void fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    }).catch(() => undefined);
  }
}
