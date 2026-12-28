/**
 * Opens Cashfree's checkout through its official SDK.
 *
 * The SDK is native code, so it exists only in a development or store build, never in Expo Go. It is
 * loaded on demand: a build without it still runs, and the payment screen explains what's missing.
 * A result here only means the checkout closed. The server decides whether the order is paid.
 */
import { NativeModules } from 'react-native';

import type { Checkout } from '@/services/api';

/** "upi" lists the customer's UPI apps; "web" is Cashfree's full checkout page. */
export type CheckoutMode = 'upi' | 'web';

export function isCheckoutAvailable(): boolean {
  return Boolean(NativeModules.CashfreePgApi);
}

/**
 * Opens the checkout and calls `onClose` when the SDK reports back. The SDK can stay silent if it
 * fails internally, so callers must also offer a way to check with the server or try again.
 * Returns a function that stops listening.
 */
export function openCheckout(checkout: Checkout, mode: CheckoutMode, onClose: () => void): () => void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { CFPaymentGatewayService } = require('react-native-cashfree-pg-sdk') as typeof import('react-native-cashfree-pg-sdk');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const contract = require('cashfree-pg-api-contract') as typeof import('cashfree-pg-api-contract');

  // The environment always comes from the server, and an unknown one must not become a default.
  const { SANDBOX, PRODUCTION } = contract.CFEnvironment;
  const environment = [SANDBOX, PRODUCTION].find((e) => e === checkout.environment);
  if (!environment) throw new Error('Payments are briefly unavailable. Please try again soon.');

  const session = new contract.CFSession(checkout.session_id, checkout.gateway_order_id, environment);
  const stop = () => CFPaymentGatewayService.removeCallback();
  const finish = () => {
    stop();
    onClose();
  };
  stop(); // never leave two listeners behind
  CFPaymentGatewayService.setCallback({ onVerify: finish, onError: finish });
  try {
    if (mode === 'upi') CFPaymentGatewayService.doUPIPayment(new contract.CFUPIIntentCheckoutPayment(session, null));
    else CFPaymentGatewayService.doWebPayment(session);
  } catch (e) {
    stop();
    throw e;
  }
  return stop;
}
