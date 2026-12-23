/**
 * Where we're delivering to: the customer's selected saved address and whether we can deliver
 * there right now (the backend checks the address's map pin against the admin's service areas).
 *
 * Everyone can browse and check prices; ordering is blocked only when the selected address is
 * outside every area, orders are paused, or the address has no map pin.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/context/AuthContext';
import { kv } from '@/lib/kv';
import { api, type Address, type DeliveryCheck } from '@/services/api';

const SELECTED_KEY = 'ezprint.delivery-address';

interface DeliveryContextValue {
  /** Saved addresses; null while the first load is in flight. Always [] for guests. */
  addresses: Address[] | null;
  selected: Address | null;
  delivery: DeliveryCheck | null;
  /** True when there is a selected address and we can't deliver to it: disable ordering. */
  blocked: boolean;
  refresh: () => Promise<Address[]>;
  select: (id: number) => void;
}

const DeliveryContext = createContext<DeliveryContextValue | null>(null);

export function DeliveryProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const [loaded, setLoaded] = useState<{ userId: number; list: Address[] } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (status !== 'authed' || !user) return [];
    const list = await api.addresses();
    setLoaded({ userId: user.id, list });
    return list;
  }, [status, user]);

  useEffect(() => {
    let active = true;
    kv.get(SELECTED_KEY)
      .then((saved) => {
        if (active && saved) setSelectedId(Number(saved));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Load (or reload) whenever the signed-in user changes.
  const userId = status === 'authed' ? user?.id : undefined;
  useEffect(() => {
    if (userId === undefined) return;
    let active = true;
    api
      .addresses()
      .then((list) => {
        if (active) setLoaded({ userId, list });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);

  const select = useCallback((id: number) => {
    setSelectedId(id);
    kv.set(SELECTED_KEY, String(id)).catch(() => undefined);
  }, []);

  const addresses = useMemo(
    () => (userId === undefined ? [] : loaded && loaded.userId === userId ? loaded.list : null),
    [userId, loaded]
  );
  const selected =
    addresses?.find((a) => a.id === selectedId) ?? addresses?.find((a) => a.is_default) ?? addresses?.[0] ?? null;
  const delivery = selected?.delivery ?? null;
  const blocked = Boolean(selected) && !selected?.serviceable;

  const value = useMemo(
    () => ({ addresses, selected, delivery, blocked, refresh, select }),
    [addresses, selected, delivery, blocked, refresh, select]
  );
  return <DeliveryContext.Provider value={value}>{children}</DeliveryContext.Provider>;
}

export function useDelivery(): DeliveryContextValue {
  const ctx = useContext(DeliveryContext);
  if (!ctx) throw new Error('useDelivery must be used inside DeliveryProvider');
  return ctx;
}

/** One line for headers and rows: "Flat 302, Green Park, New Delhi". */
export function shortAddress(a: Address): string {
  return [a.line1, a.line2, a.city].filter(Boolean).join(', ');
}
