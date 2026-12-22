import { Palette } from '@/constants/designTokens';

/** Paise → "₹1,234" / "₹12.50". */
export function rupees(paise: number): string {
  const value = paise / 100;
  const hasFraction = paise % 100 !== 0;
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${date
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    .toLowerCase()}`;
}

/** "Tomorrow, 6:30 pm" style delivery promise. */
export function deliveryPromise(fromIso?: string | null): string {
  const base = fromIso ? new Date(fromIso) : new Date(Date.now() + 24 * 3600 * 1000);
  const today = new Date();
  const isTomorrow = base.getDate() !== today.getDate();
  const time = base.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  return `${isTomorrow ? 'Tomorrow' : 'Today'}, ${time}`;
}

export function countdown(ms: number): string {
  const abs = Math.max(0, Math.abs(ms));
  const h = Math.floor(abs / 3.6e6);
  const m = Math.floor((abs % 3.6e6) / 6e4);
  const s = Math.floor((abs % 6e4) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Burning the midnight oil';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function initials(name?: string | null, email?: string | null): string {
  const source = (name || email || '?').trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (name && parts[1] ? parts[1][0] : '')).toUpperCase();
}

export const ORDER_STATUS = {
  awaiting_payment: { label: 'Awaiting payment', color: Palette.textSecondary, soft: Palette.surfaceSubtle },
  confirmed: { label: 'Confirmed', color: Palette.primaryBright, soft: Palette.primarySoft },
  printing: { label: 'Printing', color: Palette.printingAmber, soft: Palette.printingSoft },
  out_for_delivery: { label: 'Out for delivery', color: Palette.primary, soft: Palette.primarySoft },
  delivered: { label: 'Delivered', color: Palette.slaSuccess, soft: Palette.slaSoft },
  cancelled: { label: 'Cancelled', color: Palette.error, soft: Palette.errorSoft },
} as const;

export type OrderStatus = keyof typeof ORDER_STATUS;

export const ORDER_STEPS: OrderStatus[] = [
  'awaiting_payment',
  'confirmed',
  'printing',
  'out_for_delivery',
  'delivered',
];

export const STEP_LABELS: Record<string, string> = {
  awaiting_payment: 'Placed',
  confirmed: 'Confirmed',
  printing: 'Printing',
  out_for_delivery: 'On the way',
  delivered: 'Delivered',
};

export function isActiveOrder(status: string): boolean {
  return ['confirmed', 'printing', 'out_for_delivery'].includes(status);
}
