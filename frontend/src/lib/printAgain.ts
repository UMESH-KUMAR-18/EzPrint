import { router } from 'expo-router';

import type { Order } from '@/services/api';

/**
 * "Print it again" for a delivered order. Files are deleted after delivery (our privacy promise),
 * so this opens the service with the same options pre-selected and asks for the file again.
 */
export function printAgain(order: Pick<Order, 'service_slug' | 'preferences' | 'code'>): void {
  router.push({
    pathname: '/service/[slug]',
    params: { slug: order.service_slug, prefs: JSON.stringify(order.preferences ?? {}), from: order.code },
  });
}
