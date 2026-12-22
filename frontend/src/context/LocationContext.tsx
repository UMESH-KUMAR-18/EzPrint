import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { kv } from '@/lib/kv';
import { api, type PinCodeCheckResult } from '@/services/api';

const PIN_KEY = 'ezprint.pin-code';

interface LocationContextValue {
  pin: string | null;
  check: PinCodeCheckResult | null;
  ready: boolean;
  /** Verify and remember a pin code; returns the server's serviceability answer. */
  setPin: (pin: string) => Promise<PinCodeCheckResult>;
  recheck: () => Promise<void>;
}

const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [pin, setPinState] = useState<string | null>(null);
  const [check, setCheck] = useState<PinCodeCheckResult | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await kv.get(PIN_KEY).catch(() => null);
      if (!active) return;
      setPinState(saved);
      setReady(true);
      if (saved) {
        const result = await api.checkPin(saved).catch(() => null);
        if (active) setCheck(result);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const setPin = useCallback(async (next: string) => {
    const result = await api.checkPin(next);
    setPinState(next);
    setCheck(result);
    await kv.set(PIN_KEY, next).catch(() => undefined);
    return result;
  }, []);

  const recheck = useCallback(async () => {
    if (!pin) return;
    const result = await api.checkPin(pin).catch(() => null);
    if (result) setCheck(result);
  }, [pin]);

  const value = useMemo(
    () => ({ pin, check, ready, setPin, recheck }),
    [pin, check, ready, setPin, recheck]
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside LocationProvider');
  return ctx;
}
