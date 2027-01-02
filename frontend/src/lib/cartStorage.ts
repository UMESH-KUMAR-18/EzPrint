import { File, Paths } from 'expo-file-system';

/**
 * The cart, kept on the phone so it survives closing the app. It lives in the app's private
 * documents folder: a cart with photos outgrows the keychain's 2 KB limit, and it holds file names
 * and options but no login or payment details.
 */
const file = () => new File(Paths.document, 'cart.json');

export const cartStorage = {
  /** Blocking, so the cart is there on the first frame. */
  load(): string | null {
    try {
      const saved = file();
      return saved.exists ? saved.textSync() : null;
    } catch {
      return null;
    }
  },
  save(value: string): void {
    try {
      file().write(value);
    } catch {
      /* A full phone only costs the customer their saved cart, never the one on screen. */
    }
  },
};
