/**
 * The cart: any number of configured services, ordered and paid for together. It is kept on the
 * phone, works for guests, and is always priced by the server (one bill, one delivery fee).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/context/AuthContext';
import { cartStorage } from '@/lib/cartStorage';
import { isImage } from '@/lib/files';
import { api, renewPreview, type CartItemQuote, type Quote, type Service } from '@/services/api';

/** Same limit as the server (MAX_CART_ITEMS). */
export const MAX_CART_ITEMS = 10;

export interface DraftFile {
  key: string;
  name: string;
  uri: string;
  mimeType: string;
  size: number;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  uploadId?: string;
  pageCount?: number | null;
  /** Opens page pictures of a document; photos are shown straight from the phone. */
  previewToken?: string | null;
  error?: string;
}

export interface CartItem {
  id: string;
  service: Pick<Service, 'slug' | 'name'>;
  files: DraftFile[];
  preferences: Record<string, string | number>;
  notes: string;
}

interface CartContextValue {
  items: CartItem[];
  /** One bill for everything that can be ordered; null until the server has priced it. */
  quote: Quote | null;
  /** The server's price for an item, or the reason it can't be ordered. */
  priceOf: (id: string) => CartItemQuote | null;
  /** The cart changed and its new price is on the way. */
  pricing: boolean;
  /** The server couldn't be reached. */
  priceError: string | null;
  add: (item: Omit<CartItem, 'id'>) => void;
  update: (id: string, item: Omit<CartItem, 'id'>) => void;
  remove: (id: string) => void;
  clear: () => void;
  /** Ask the server for today's prices again. */
  refresh: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function savedItems(): CartItem[] {
  try {
    const saved: unknown = JSON.parse(cartStorage.load() ?? '[]');
    return Array.isArray(saved) ? (saved as CartItem[]).filter((i) => i?.id && i.service?.slug && Array.isArray(i.files)) : [];
  } catch {
    return [];
  }
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Only what affects the price: a renewed preview link must not trigger a new quote. */
const priceKey = (items: CartItem[]) => JSON.stringify(items.map((i) => [i.id, i.service.slug, i.preferences, i.files.map((f) => f.uploadId)]));

export function CartProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const [items, setItems] = useState<CartItem[]>(savedItems);
  const [priced, setPriced] = useState<{ key: string; quote: Quote | null; byId: Record<string, CartItemQuote> } | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  // Signing out empties the cart: its files belong to that account.
  const [lastStatus, setLastStatus] = useState(status);
  if (status !== lastStatus) {
    setLastStatus(status);
    if (lastStatus === 'authed' && status === 'guest') setItems([]);
  }

  useEffect(() => cartStorage.save(JSON.stringify(items)), [items]);

  const key = priceKey(items);
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);

  useEffect(() => {
    const cart = latest.current;
    if (!cart.length || status === 'loading') return;
    let active = true;
    api
      .cartQuote(cart.map(toOrderItem))
      .then((result) => {
        if (!active) return;
        setPriced({ key, quote: result.quote, byId: Object.fromEntries(cart.map((item, i) => [item.id, result.items[i]])) });
        setPriceError(null);
      })
      .catch((e: unknown) => {
        if (active) setPriceError(e instanceof Error ? e.message : 'Could not price your cart.');
      });
    return () => {
      active = false;
    };
  }, [key, status, round]);

  // Document previews expire for privacy, so a cart from an earlier visit needs fresh links.
  const renewed = useRef(false);
  useEffect(() => {
    if (status === 'loading' || renewed.current) return;
    renewed.current = true;
    const documents = latest.current.flatMap((i) => i.files).filter((f) => f.uploadId && !isImage(f.mimeType));
    documents.forEach((file) => {
      renewPreview(file.uploadId!)
        .then((previewToken) => {
          if (!previewToken) return;
          setItems((list) => list.map((i) => ({ ...i, files: i.files.map((f) => (f.uploadId === file.uploadId ? { ...f, previewToken } : f)) })));
        })
        .catch(() => undefined);
    });
  }, [status]);

  const add = useCallback((item: Omit<CartItem, 'id'>) => setItems((list) => [...list, { ...item, id: newId() }]), []);
  const update = useCallback((id: string, item: Omit<CartItem, 'id'>) => setItems((list) => list.map((i) => (i.id === id ? { ...item, id } : i))), []);
  const remove = useCallback((id: string) => setItems((list) => list.filter((i) => i.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      // The last bill stays on screen (dimmed) while a new one loads, but never for an empty cart.
      quote: items.length ? (priced?.quote ?? null) : null,
      priceOf: (id) => priced?.byId[id] ?? null,
      pricing: items.length > 0 && priced?.key !== key,
      priceError: items.length ? priceError : null,
      add,
      update,
      remove,
      clear,
      refresh,
    }),
    [items, priced, key, priceError, add, update, remove, clear, refresh]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/** A cart item as the server takes it, for pricing and for the order itself. */
export function toOrderItem(item: CartItem) {
  return {
    service_slug: item.service.slug,
    preferences: item.preferences,
    upload_ids: item.files.flatMap((f) => (f.uploadId ? [f.uploadId] : [])),
    notes: item.notes || null,
  };
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
