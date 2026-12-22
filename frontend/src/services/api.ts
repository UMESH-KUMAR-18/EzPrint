import { ApiError, detailFrom, getAccessToken, refreshSession, type AuthUser } from '@/services/auth';
import { getApiBaseUrl } from '@/services/api-base';

export { getApiBaseUrl };

// ----------------------------------------------------------------------------- types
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
  city?: string | null;
  zone_name?: string | null;
}

/** Option is only shown (and priced) when another option currently has this value. */
export interface ShowIf {
  key: string;
  value: string;
}

export interface ChoiceOption {
  key: string;
  label: string;
  type: 'choice';
  show_if?: ShowIf;
  default: string;
  choices: { value: string; label: string; hint: string | null }[];
}

export interface StepperOption {
  key: string;
  label: string;
  type: 'stepper';
  show_if?: ShowIf;
  /** Cap the stepper at the number of uploaded pages. */
  cap_to_pages?: boolean;
  default: number;
  min: number;
  max: number;
  step: number;
  unit: string | null;
}

export type ServiceOption = ChoiceOption | StepperOption;

export interface Service {
  slug: string;
  name: string;
  tagline: string;
  /** 'any' = PDF or photos (e.g. Print & Laminate). */
  upload_kind: 'pdf' | 'image' | 'any' | 'none';
  badge: string | null;
  max_files: number;
  options: ServiceOption[];
  pricing: Record<string, number>;
  rate_card: { label: string; value: string }[];
  is_active: boolean;
}

export interface AppConfig {
  brand_name: string;
  support_email: string | null;
  support_phone: string | null;
  support_hours: string | null;
  max_upload_mb: number;
}

/** Whether an option should be visible for the current preferences. */
export function isOptionVisible(option: ServiceOption, prefs: Record<string, string | number>): boolean {
  if (!option.show_if) return true;
  const current = prefs[option.show_if.key];
  return String(current) === option.show_if.value;
}

export interface Banner {
  id: number;
  title: string | null;
  subtitle: string | null;
  image_url: string;
  cta_label: string | null;
  action_type: 'none' | 'service' | 'url' | string;
  action_value: string | null;
}

export interface Quote {
  lines: { label: string; amount: number }[];
  subtotal: number;
  delivery_fee: number;
  delivery_label: string;
  free_delivery_above: number | null;
  total: number;
  summary: string;
  currency: string;
  preferences: Record<string, string | number>;
}

export interface UploadRecord {
  id: string;
  kind: string;
  filename: string;
  content_type: string;
  size_bytes: number | null;
  page_count: number | null;
  status: string;
}

export interface AddressInput {
  label: string;
  full_name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  city: string;
  state: string;
  pin_code: string;
  is_default?: boolean;
}

export interface Address extends AddressInput {
  id: number;
  is_default: boolean;
  serviceable: boolean;
}

export interface PaymentInfo {
  upi_url: string | null;
  payee_vpa: string | null;
  payee_name: string;
  amount: number;
  configured: boolean;
  dev_simulation: boolean;
}

export interface Order {
  id: number;
  code: string;
  service_slug: string;
  service_name: string;
  preferences: Record<string, string | number>;
  files: { upload_id: string; name: string; page_count: number | null; content_type: string }[];
  address: Record<string, string | null>;
  pin_code: string;
  quote: Omit<Quote, 'preferences'>;
  total_paise: number;
  status: string;
  payment_status: string;
  payment_ref: string | null;
  status_history: { status: string; at: string; note: string | null }[];
  notes: string | null;
  sla_deadline: string | null;
  created_at: string;
  payment: PaymentInfo | null;
}

// ----------------------------------------------------------------------------- client
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

let unauthorizedHandler: (() => void) | null = null;
/** AuthContext registers this so an expired session signs the user out everywhere. */
export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function request<T>(
  path: string,
  { method = 'GET', body, auth = false }: { method?: Method; body?: unknown; auth?: boolean } = {},
  retried = false
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = await getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(detailFrom(null, 0), 0);
  }

  if (response.status === 401 && token && !retried) {
    const refreshed = await refreshSession().catch(() => null);
    if (refreshed) return request<T>(path, { method, body, auth }, true);
    if (auth) unauthorizedHandler?.();
  }
  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(detailFrom(payload, response.status), response.status);
  return payload as T;
}

// ----------------------------------------------------------------------------- endpoints
export const api = {
  health: () => request<HealthStatus>('/health'),
  checkPin: (pin: string) =>
    request<PinCodeCheckResult>(`/serviceability/check/${encodeURIComponent(pin.trim())}`),

  services: () => request<Service[]>('/services'),
  service: (slug: string) => request<Service>(`/services/${encodeURIComponent(slug)}`),
  banners: (pin?: string | null) =>
    request<Banner[]>(`/banners${pin ? `?pin_code=${encodeURIComponent(pin)}` : ''}`),
  quote: (body: {
    service_slug: string;
    preferences: Record<string, string | number>;
    files: { upload_id?: string; page_count?: number | null }[];
  }) => request<Quote>('/quote', { method: 'POST', body }),

  me: () => request<AuthUser>('/me', { auth: true }),
  updateMe: (body: { full_name?: string; phone?: string }) =>
    request<AuthUser>('/me', { method: 'PATCH', body, auth: true }),

  addresses: () => request<Address[]>('/addresses', { auth: true }),
  createAddress: (body: AddressInput) =>
    request<Address>('/addresses', { method: 'POST', body, auth: true }),
  updateAddress: (id: number, body: AddressInput) =>
    request<Address>(`/addresses/${id}`, { method: 'PUT', body, auth: true }),
  makeDefaultAddress: (id: number) =>
    request<Address>(`/addresses/${id}/default`, { method: 'POST', auth: true }),
  deleteAddress: (id: number) =>
    request<void>(`/addresses/${id}`, { method: 'DELETE', auth: true }),

  orders: () => request<Order[]>('/orders', { auth: true }),
  order: (id: number) => request<Order>(`/orders/${id}`, { auth: true }),
  createOrder: (body: {
    service_slug: string;
    preferences: Record<string, string | number>;
    upload_ids: string[];
    address_id: number;
    notes?: string | null;
  }) => request<Order>('/orders', { method: 'POST', body, auth: true }),
  confirmPayment: (id: number, reference?: string | null) =>
    request<Order>(`/orders/${id}/payment/confirm`, {
      method: 'POST',
      body: { reference: reference || null },
      auth: true,
    }),
  simulatePayment: (id: number) =>
    request<Order>(`/orders/${id}/payment/simulate`, { method: 'POST', auth: true }),
  cancelOrder: (id: number) =>
    request<Order>(`/orders/${id}/cancel`, { method: 'POST', auth: true }),
  /** Same files, options and address as a past order, priced at today's rates. */
  reorder: (id: number) =>
    request<Order>(`/orders/${id}/reorder`, { method: 'POST', auth: true }),
  appConfig: () => request<AppConfig>('/app-config'),
};

// ----------------------------------------------------------------------------- uploads
/**
 * Upload a local file straight to object storage with a pre-signed URL.
 * The bytes never pass through the FastAPI process memory.
 */
export async function uploadFile(
  file: { uri: string; name: string; mimeType: string; size: number },
  kind: 'document' | 'image',
  onProgress: (fraction: number) => void
): Promise<UploadRecord> {
  const presigned = await request<{
    upload: UploadRecord;
    upload_url: string;
    method: string;
    headers: Record<string, string>;
  }>('/uploads/presign', {
    method: 'POST',
    body: { filename: file.name, content_type: file.mimeType, size_bytes: file.size, kind },
  });

  const blob = await (await fetch(file.uri)).blob();
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(presigned.method, presigned.upload_url);
    Object.entries(presigned.headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else {
        let message = `Upload failed (${xhr.status}).`;
        try {
          message = detailFrom(JSON.parse(xhr.responseText), xhr.status);
        } catch {
          /* non-JSON storage error */
        }
        reject(new ApiError(message, xhr.status));
      }
    };
    xhr.onerror = () => reject(new ApiError('Upload failed. Check your connection.', 0));
    xhr.send(blob);
  });
  onProgress(1);
  return request<UploadRecord>(`/uploads/${presigned.upload.id}/complete`, { method: 'POST' });
}

// Backwards-compatible helpers ------------------------------------------------------
export const fetchHealthStatus = api.health;
export const checkPinCodeServiceability = api.checkPin;
