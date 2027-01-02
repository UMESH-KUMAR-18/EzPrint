import { ApiError, detailFrom, getAccessToken, refreshSession, type AuthTokens, type AuthUser } from '@/services/auth';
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
  /** Home-screen section: everyday prints, or prints for shops & restaurants. */
  category?: 'everyday' | 'business';
  /** Listed on the home dashboard. Every service is always on the Services tab. */
  show_on_home?: boolean;
  /** One line under the upload button. */
  upload_hint?: string | null;
  /** Placeholder for the printer-instructions box. */
  notes_hint?: string | null;
  /** For 'any' uploads: which picker is the big button. */
  upload_prefers?: 'pdf' | 'image' | null;
  /** Cheapest orderable item, shown as "from ₹2" ("per page"). */
  price_from?: string | null;
  price_unit?: string | null;
}

export interface AppConfig {
  brand_name: string;
  support_email: string | null;
  support_phone: string | null;
  support_hours: string | null;
  max_upload_mb: number;
  /** The server can turn Word files into printable PDFs. Older servers leave this out. */
  accepts_word?: boolean;
  /** The shop: where the map opens when the customer's location is off. */
  map_center: { latitude: number; longitude: number } | null;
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
  /** Readable chips for the chosen options, e.g. ["Colour", "Double-sided", "2 copies"]. */
  preference_labels?: string[];
}

/** One service in a cart, as sent to the server. */
export interface CartItemInput {
  service_slug: string;
  preferences: Record<string, string | number>;
  upload_ids: string[];
  notes?: string | null;
}

export interface CartItemQuote {
  service_slug: string;
  quote: Quote | null;
  /** Why this item can't be ordered as it is (service paused, file deleted…). */
  error: string | null;
}

/** Each item in the order it was sent, and one bill with a single delivery fee. */
export interface CartQuote {
  items: CartItemQuote[];
  quote: Quote | null;
}

export interface UploadRecord {
  id: string;
  kind: string;
  filename: string;
  content_type: string;
  size_bytes: number | null;
  page_count: number | null;
  status: string;
  /** Documents only: opens real page pictures (see `previewPageUrl`). Expires after a while. */
  preview_token?: string | null;
}

/** Can we deliver to a point right now? Mirrors the backend's DeliveryCheckOut. */
export interface DeliveryCheck {
  serviceable: boolean;
  reason: 'ok' | 'outside' | 'paused' | 'no_pin';
  title: string;
  message: string;
  zone_name?: string | null;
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
  /** Exact doorstep from the map pin. */
  latitude?: number | null;
  longitude?: number | null;
  is_default?: boolean;
}

export interface Address extends AddressInput {
  id: number;
  is_default: boolean;
  serviceable: boolean;
  delivery?: DeliveryCheck | null;
}

export interface PaymentInfo {
  /** "cashfree" is confirmed automatically; "upi" is a direct transfer a person verifies. */
  provider: 'cashfree' | 'upi';
  environment: string | null;
  upi_url: string | null;
  payee_vpa: string | null;
  payee_name: string;
  amount: number;
  configured: boolean;
  dev_simulation: boolean;
}

/** Opens one Cashfree checkout. Issued by the server; contains no credentials. */
export interface Checkout {
  environment: string;
  session_id: string;
  gateway_order_id: string;
}

export interface PaymentState {
  order: Order;
  attempt_status: 'INITIATED' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'USER_CANCELLED' | 'REFUNDED' | null;
  checkout: Checkout | null;
}

/** One service within an order. */
export interface OrderItem {
  service_slug: string;
  service_name: string;
  preferences: Record<string, string | number>;
  preference_labels: string[];
  files: OrderFile[];
  notes: string | null;
  summary: string;
  subtotal: number;
}

export interface OrderFile {
  upload_id: string;
  name: string;
  page_count: number | null;
  content_type: string;
}

export interface Order {
  id: number;
  code: string;
  service_slug: string;
  service_name: string;
  preferences: Record<string, string | number>;
  files: OrderFile[];
  /** Every service in the order; always at least one. */
  items: OrderItem[];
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
  preference_labels?: string[];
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
let servicesCache: Service[] | null = null;

/** The last service list fetched. The launch screen prefetches it so home paints without skeletons. */
export function cachedServices(): Service[] | null {
  return servicesCache;
}

export const api = {
  health: () => request<HealthStatus>('/health'),
  checkLocation: (latitude: number, longitude: number) =>
    request<DeliveryCheck>('/serviceability/location', { method: 'POST', body: { latitude, longitude } }),
  checkPin: (pin: string) =>
    request<PinCodeCheckResult>(`/serviceability/check/${encodeURIComponent(pin.trim())}`),

  services: () =>
    request<Service[]>('/services').then((list) => {
      servicesCache = list;
      return list;
    }),
  service: (slug: string) => request<Service>(`/services/${encodeURIComponent(slug)}`),
  banners: (pin?: string | null) =>
    request<Banner[]>(`/banners${pin ? `?pin_code=${encodeURIComponent(pin)}` : ''}`),
  quote: (body: {
    service_slug: string;
    preferences: Record<string, string | number>;
    files: { upload_id?: string; page_count?: number | null }[];
  }) => request<Quote>('/quote', { method: 'POST', body }),

  me: () => request<AuthUser>('/me', { auth: true }),
  /** Signed in: check the current password (if any) and email a confirmation code. */
  passwordChangeCode: (currentPassword?: string) =>
    request<{ message: string; expires_in: number }>('/auth/password/change-code', {
      method: 'POST',
      body: { current_password: currentPassword || null },
      auth: true,
    }),
  /** Signed in: change (or set) the password. Other devices are signed out; this one gets new tokens. */
  changePassword: (body: { current_password?: string; new_password: string; code: string }) =>
    request<AuthTokens>('/auth/password/change', { method: 'POST', body, auth: true }),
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
  cartQuote: (items: CartItemInput[]) => request<CartQuote>('/cart/quote', { method: 'POST', body: { items } }),
  /** Everything in the cart becomes one order with one payment. */
  createOrder: (body: { items: CartItemInput[]; address_id: number }) => request<Order>('/orders', { method: 'POST', body, auth: true }),
  confirmPayment: (id: number, reference?: string | null) =>
    request<Order>(`/orders/${id}/payment/confirm`, {
      method: 'POST',
      body: { reference: reference || null },
      auth: true,
    }),
  /** Cashfree: open a checkout, or get the one already open for this order. */
  startPayment: (id: number) =>
    request<PaymentState>(`/orders/${id}/payment/start`, { method: 'POST', auth: true }),
  /** Cashfree: ask the server to check what really happened to the payment. */
  verifyPayment: (id: number) =>
    request<PaymentState>(`/orders/${id}/payment/verify`, { method: 'POST', auth: true }),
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

/** A picture of one real page (1-based) of an uploaded document, drawn by our own server. */
export function previewPageUrl(token: string, page: number, size: 'thumb' | 'page'): string {
  return `${getApiBaseUrl()}/uploads/preview/${token}?page=${page}&width=${size === 'thumb' ? 360 : 1440}`;
}

/** Preview links expire for privacy; the file's owner can ask for a fresh one. */
export async function renewPreview(uploadId: string): Promise<string | null> {
  const record = await request<UploadRecord>(`/uploads/${uploadId}/complete`, { method: 'POST' });
  return record.preview_token ?? null;
}

// Backwards-compatible helpers ------------------------------------------------------
export const fetchHealthStatus = api.health;
export const checkPinCodeServiceability = api.checkPin;
