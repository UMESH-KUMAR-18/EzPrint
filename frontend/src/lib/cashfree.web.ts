/** Checkout needs the phone app; on the web the payment screen says so. */
import type { Checkout } from '@/services/api';

export type CheckoutMode = 'upi' | 'web';

export function isCheckoutAvailable(): boolean {
  return false;
}

export function openCheckout(_checkout: Checkout, _mode: CheckoutMode, _onClose: () => void): () => void {
  throw new Error('Open EzPrint on your phone to pay.');
}
