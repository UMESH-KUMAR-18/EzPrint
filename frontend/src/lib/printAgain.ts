import { router } from 'expo-router';

import type { OrderItem } from '@/services/api';

/**
 * "Print it again" for one service of a delivered order. Files are deleted after delivery (our privacy promise),
 * so this opens the service with the same options pre-selected and asks for the file again.
 */
export function printAgain(item: Pick<OrderItem, 'service_slug' | 'preferences'>, orderCode: string): void {
  router.push({
    pathname: '/service/[slug]',
    params: { slug: item.service_slug, prefs: JSON.stringify(item.preferences ?? {}), from: orderCode },
  });
}
