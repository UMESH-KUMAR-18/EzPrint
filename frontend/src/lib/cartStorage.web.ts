const KEY = 'ezprint.cart';

/** Browser version of cartStorage.ts. */
export const cartStorage = {
  load(): string | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  save(value: string): void {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* Storage can be full or blocked; the cart still works until the tab closes. */
    }
  },
};
